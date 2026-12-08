"""Tests for all MS2 RabbitMQ consumers, idempotency guards, and DLQ handling."""

from __future__ import annotations

import json
import threading
import uuid
from datetime import datetime, timezone as dt_timezone
from unittest.mock import MagicMock, patch

import pika.exceptions
from django.test import TestCase, override_settings

from catalogue.models import OfferStatus, ProductType
from common.algiers import algiers_calendar_date
from inventory.models import MovementType, StockMovement
from messaging.consumers import (
    dispatch_queue_message,
    make_pika_callback,
    run_consumer_session,
    start_consumers,
)
from messaging.rabbitmq import QUEUE_SPECS
from shops.models import ShopSnapshot, ShopStatus
from tests.api_helpers import (
    DEFAULT_MERCHANT_ID,
    DEFAULT_SHOP_ID,
    OTHER_SHOP_ID,
    future,
    make_category,
    make_offer,
    make_shop,
    past,
)


def _envelope(event_type: str, payload: dict) -> bytes:
    return json.dumps(
        {
            "eventId": str(uuid.uuid4()),
            "type": event_type,
            "occurredAt": "2026-06-01T10:00:00.000Z",
            "payload": payload,
        }
    ).encode("utf-8")


class ShopConsumerTests(TestCase):
    def test_shop_created_creates_snapshot_and_is_idempotent(self) -> None:
        shop_id = str(uuid.uuid4())
        merchant_id = str(uuid.uuid4())

        dispatch_queue_message(
            "ms2.shop.events",
            _envelope(
                "shop.created",
                {
                    "shopId": shop_id,
                    "merchantId": merchant_id,
                    "name": "Boulangerie El Bahia",
                    "address": "Oran Centre",
                    "latitude": 35.6971,
                    "longitude": -0.6308,
                    "status": "PENDING",
                    "averageRating": 4.2,
                },
            ),
        )

        snap = ShopSnapshot.objects.get(pk=shop_id)
        self.assertEqual(snap.status, ShopStatus.CLOSED)
        self.assertEqual(snap.merchant_id, merchant_id)

        snap.name = "Locally Edited"
        snap.save(update_fields=["name"])

        # Redelivery must not overwrite existing snapshot.
        dispatch_queue_message(
            "ms2.shop.events",
            _envelope(
                "shop.created",
                {
                    "shopId": shop_id,
                    "merchantId": merchant_id,
                    "name": "Stale Redelivery Name",
                    "status": "APPROVED",
                },
            ),
        )
        snap.refresh_from_db()
        self.assertEqual(snap.name, "Locally Edited")
        self.assertEqual(snap.status, ShopStatus.CLOSED)

    def test_shop_updated_rating_and_status_changed(self) -> None:
        shop = make_shop(status=ShopStatus.CLOSED, average_rating=0.0)

        dispatch_queue_message(
            "ms2.shop.events",
            _envelope("shop.updated", {"shopId": shop.id, "name": "Boulangerie Moderne"}),
        )
        dispatch_queue_message(
            "ms2.shop.events",
            _envelope(
                "shop.rating_updated",
                {"shopId": shop.id, "averageRating": 4.85, "salesCount": 27},
            ),
        )
        dispatch_queue_message(
            "ms2.shop.events",
            _envelope("shop.status_changed", {"shopId": shop.id, "status": "APPROVED"}),
        )

        shop.refresh_from_db()
        self.assertEqual(shop.name, "Boulangerie Moderne")
        self.assertAlmostEqual(shop.average_rating, 4.85)
        self.assertEqual(shop.sales_count, 27)
        self.assertEqual(shop.status, ShopStatus.ACTIVE)


class MerchantConsumerTests(TestCase):
    def test_merchant_approved_and_rejected(self) -> None:
        shop = make_shop(status=ShopStatus.CLOSED, merchant_id="")

        dispatch_queue_message(
            "ms2.merchant.events",
            _envelope(
                "merchant.approved",
                {"shopId": shop.id, "merchantId": DEFAULT_MERCHANT_ID},
            ),
        )
        shop.refresh_from_db()
        self.assertEqual(shop.status, ShopStatus.ACTIVE)
        self.assertEqual(shop.merchant_id, DEFAULT_MERCHANT_ID)

        dispatch_queue_message(
            "ms2.merchant.events",
            _envelope("merchant.rejected", {"shopId": shop.id}),
        )
        shop.refresh_from_db()
        self.assertEqual(shop.status, ShopStatus.CLOSED)

    def test_merchant_approved_missing_snapshot_nacks_to_dlq(self) -> None:
        channel = MagicMock()
        method = MagicMock(delivery_tag=42)
        cb = make_pika_callback("ms2.merchant.events")

        cb(
            channel,
            method,
            None,
            _envelope("merchant.approved", {"shopId": str(uuid.uuid4())}),
        )

        channel.basic_nack.assert_called_once_with(delivery_tag=42, requeue=False)
        channel.basic_ack.assert_not_called()

    @patch("messaging.consumers.publish_event", return_value=True)
    def test_merchant_suspended_and_reactivated_preserve_and_restore_previous_status(
        self, mock_publish
    ) -> None:
        active_shop = make_shop(status=ShopStatus.ACTIVE)
        closed_shop = make_shop(
            id=OTHER_SHOP_ID,
            merchant_id=DEFAULT_MERCHANT_ID,
            status=ShopStatus.CLOSED,
        )
        cat = make_category()

        offer_active = make_offer(active_shop, cat, status=OfferStatus.ACTIVE)
        offer_pending = make_offer(active_shop, cat, status=OfferStatus.PENDING_VERIFICATION)
        offer_draft = make_offer(active_shop, cat, status=OfferStatus.DRAFT)
        offer_will_expire = make_offer(active_shop, cat, status=OfferStatus.ACTIVE)
        offer_closed_shop = make_offer(closed_shop, cat, status=OfferStatus.ACTIVE)

        dispatch_queue_message(
            "ms2.merchant.events",
            _envelope("merchant.suspended", {"merchantId": DEFAULT_MERCHANT_ID}),
        )

        for o in (offer_active, offer_pending, offer_draft, offer_will_expire, offer_closed_shop):
            o.refresh_from_db()

        self.assertEqual(offer_active.status, OfferStatus.HIDDEN)
        self.assertEqual(offer_active.previous_status, OfferStatus.ACTIVE)
        self.assertEqual(offer_pending.status, OfferStatus.HIDDEN)
        self.assertEqual(offer_pending.previous_status, OfferStatus.PENDING_VERIFICATION)
        self.assertEqual(offer_draft.status, OfferStatus.DRAFT)

        # Make one hidden offer expired before reactivation so it stays HIDDEN.
        offer_will_expire.expires_at = past(1)
        offer_will_expire.save(update_fields=["expires_at"])

        dispatch_queue_message(
            "ms2.merchant.events",
            _envelope("merchant.reactivated", {"merchantId": DEFAULT_MERCHANT_ID}),
        )

        for o in (offer_active, offer_pending, offer_draft, offer_will_expire, offer_closed_shop):
            o.refresh_from_db()

        self.assertEqual(offer_active.status, OfferStatus.ACTIVE)
        self.assertIsNone(offer_active.previous_status)
        self.assertEqual(offer_pending.status, OfferStatus.PENDING_VERIFICATION)
        self.assertIsNone(offer_pending.previous_status)
        self.assertEqual(offer_will_expire.status, OfferStatus.HIDDEN)
        self.assertEqual(offer_closed_shop.status, OfferStatus.HIDDEN)


class OfferVerificationConsumerTests(TestCase):
    @patch("messaging.consumers.publish_event", return_value=True)
    def test_offer_date_verified_packaged_publishes_once_and_ignores_stale_redelivery(
        self, mock_publish
    ) -> None:
        shop = make_shop(status=ShopStatus.ACTIVE)
        cat = make_category()
        expiry = future(3)
        verif_id = "verif-1"
        offer = make_offer(
            shop,
            cat,
            product_type=ProductType.PACKAGED,
            product_expiry_date=expiry,
            status=OfferStatus.PENDING_VERIFICATION,
            verification_event_id=verif_id,
        )

        payload = {
            "offerId": offer.id,
            "verificationEventId": verif_id,
            "verified": True,
            "verifiedDate": algiers_calendar_date(expiry),
        }
        dispatch_queue_message("ms2.offer.verified", _envelope("offer.date_verified", payload))

        offer.refresh_from_db()
        self.assertEqual(offer.status, OfferStatus.ACTIVE)
        self.assertIsNone(offer.verification_event_id)
        self.assertIsNotNone(offer.published_at)
        mock_publish.assert_called_once()
        published_evt = mock_publish.call_args.args[0]
        self.assertEqual(published_evt["type"], "offer.published")
        self.assertEqual(published_evt["payload"]["offerId"], offer.id)

        # Duplicate / stale delivery is acked silently without re-publishing.
        dispatch_queue_message("ms2.offer.verified", _envelope("offer.date_verified", payload))
        mock_publish.assert_called_once()

    @patch("messaging.consumers.publish_event", return_value=True)
    def test_offer_date_verified_mismatch_manual_review_and_expired_in_review(
        self, mock_publish
    ) -> None:
        shop = make_shop(status=ShopStatus.ACTIVE)
        cat = make_category()

        mismatch_offer = make_offer(
            shop,
            cat,
            product_type=ProductType.PACKAGED,
            product_expiry_date=datetime(2028, 6, 15, 12, 0, tzinfo=dt_timezone.utc),
            expires_at=future(5),
            status=OfferStatus.PENDING_VERIFICATION,
            verification_event_id="v-mismatch",
        )
        dispatch_queue_message(
            "ms2.offer.verified",
            _envelope(
                "offer.date_verified",
                {
                    "offerId": mismatch_offer.id,
                    "verificationEventId": "v-mismatch",
                    "verified": True,
                    "verifiedDate": "2028-06-20",
                },
            ),
        )
        mismatch_offer.refresh_from_db()
        self.assertEqual(mismatch_offer.status, OfferStatus.REJECTED)
        self.assertIn("2028-06-20", mismatch_offer.rejection_reason)

        review_offer = make_offer(
            shop,
            cat,
            status=OfferStatus.PENDING_VERIFICATION,
            verification_event_id="v-review",
        )
        dispatch_queue_message(
            "ms2.offer.verified",
            _envelope(
                "offer.manual_review",
                {
                    "offerId": review_offer.id,
                    "verificationEventId": "v-review",
                    "reason": "Blurry expiry stamp",
                },
            ),
        )
        review_offer.refresh_from_db()
        self.assertEqual(review_offer.status, OfferStatus.PENDING_VERIFICATION)
        self.assertIsNone(review_offer.rejection_reason)

        # ISO-8601 timestamp crossing UTC midnight maps to Africa/Algiers calendar date.
        tz_offer = make_offer(
            shop,
            cat,
            product_type=ProductType.PACKAGED,
            product_expiry_date=datetime(2028, 6, 16, 12, 0, tzinfo=dt_timezone.utc),
            expires_at=future(5),
            status=OfferStatus.PENDING_VERIFICATION,
            verification_event_id="v-tz",
        )
        dispatch_queue_message(
            "ms2.offer.verified",
            _envelope(
                "offer.date_verified",
                {
                    "offerId": tz_offer.id,
                    "verificationEventId": "v-tz",
                    "verified": True,
                    "verifiedDate": "2028-06-15T23:30:00.000Z",  # 2028-06-16 00:30+01:00 in Algiers
                },
            ),
        )
        tz_offer.refresh_from_db()
        self.assertEqual(tz_offer.status, OfferStatus.ACTIVE)

        rejected_offer = make_offer(
            shop,
            cat,
            status=OfferStatus.PENDING_VERIFICATION,
            verification_event_id="v-reject",
        )
        dispatch_queue_message(
            "ms2.offer.verified",
            _envelope(
                "offer.date_verified.rejected",
                {
                    "offerId": rejected_offer.id,
                    "verificationEventId": "v-reject",
                    "rejectionReason": "Illegible expiry stamp",
                },
            ),
        )
        rejected_offer.refresh_from_db()
        self.assertEqual(rejected_offer.status, OfferStatus.REJECTED)
        self.assertEqual(rejected_offer.rejection_reason, "Illegible expiry stamp")

        expired_offer = make_offer(
            shop,
            cat,
            expires_at=past(1),
            status=OfferStatus.PENDING_VERIFICATION,
            verification_event_id="v-expired",
        )
        dispatch_queue_message(
            "ms2.offer.verified",
            _envelope(
                "offer.date_verified",
                {
                    "offerId": expired_offer.id,
                    "verificationEventId": "v-expired",
                    "verified": True,
                },
            ),
        )
        expired_offer.refresh_from_db()
        self.assertEqual(expired_offer.status, OfferStatus.EXPIRED)
        self.assertIsNotNone(expired_offer.expired_at)

        # Mismatch and explicit rejection each publish offer.rejected; the
        # valid packaged offer publishes offer.published; the past-deadline
        # offer publishes offer.expired with shopId for MS3.
        self.assertEqual(
            [call.args[0]["type"] for call in mock_publish.call_args_list],
            [
                "offer.rejected",
                "offer.published",
                "offer.rejected",
                "offer.expired",
            ],
        )
        expired_event = mock_publish.call_args.args[0]
        self.assertEqual(expired_event["payload"]["shopId"], shop.id)


class ReservationPickupConsumerTests(TestCase):
    def test_reservation_picked_up_increments_sales_count_once(self) -> None:
        shop = make_shop(sales_count=5)
        cat = make_category()
        offer = make_offer(shop, cat)
        res_id = str(uuid.uuid4())
        StockMovement.objects.create(
            offer_id=offer.id,
            reservation_id=res_id,
            movement_type=MovementType.RESERVE,
            quantity=3,
        )

        msg = _envelope(
            "reservation.picked_up",
            {"reservationId": res_id, "offerId": offer.id, "shopId": shop.id},
        )
        dispatch_queue_message("ms2.reservation.events", msg)
        dispatch_queue_message("ms2.reservation.events", msg)

        shop.refresh_from_db()
        self.assertEqual(shop.sales_count, 6)
        pickup = StockMovement.objects.get(
            reservation_id=res_id, movement_type=MovementType.PICKUP
        )
        self.assertEqual(pickup.quantity, 3)

    def test_malformed_json_or_missing_reserve_nacks_without_requeue(self) -> None:
        channel = MagicMock()
        cb = make_pika_callback("ms2.reservation.events")

        cb(channel, MagicMock(delivery_tag=1), None, b"{bad json")
        cb(
            channel,
            MagicMock(delivery_tag=2),
            None,
            _envelope(
                "reservation.picked_up",
                {"reservationId": str(uuid.uuid4()), "offerId": str(uuid.uuid4())},
            ),
        )

        self.assertEqual(channel.basic_nack.call_count, 2)
        channel.basic_nack.assert_any_call(delivery_tag=1, requeue=False)
        channel.basic_nack.assert_any_call(delivery_tag=2, requeue=False)
        channel.basic_ack.assert_not_called()


class ConsumerLoopLifecycleTests(TestCase):
    @override_settings(RABBITMQ_PREFETCH=10)
    @patch("messaging.consumers.pika.BlockingConnection")
    def test_run_consumer_session_registers_all_queues_with_prefetch_and_cleans_up(
        self, mock_conn_cls
    ) -> None:
        conn = MagicMock()
        chan = MagicMock()
        conn.is_open = True
        chan.is_open = True
        conn.channel.return_value = chan
        mock_conn_cls.return_value = conn

        stop_event = threading.Event()
        conn.process_data_events.side_effect = lambda time_limit=1: stop_event.set()

        run_consumer_session("amqp://forsa:forsa@localhost:5672", stop_event=stop_event)

        chan.basic_qos.assert_called_once_with(prefetch_count=10)
        consumed_queues = [c.kwargs["queue"] for c in chan.basic_consume.call_args_list]
        self.assertEqual(consumed_queues, [q for q, _ in QUEUE_SPECS])
        for c in chan.basic_consume.call_args_list:
            self.assertFalse(c.kwargs["auto_ack"])
        chan.stop_consuming.assert_called_once()
        chan.close.assert_called_once()
        conn.close.assert_called_once()

    @override_settings(
        RABBITMQ_URL="amqp://forsa:forsa@localhost:5672",
        RABBITMQ_RECONNECT_DELAY_SECONDS=0.01,
    )
    @patch("messaging.consumers.run_consumer_session")
    def test_start_consumers_reconnects_after_broker_drop(self, mock_session) -> None:
        stop_event = threading.Event()
        calls = 0

        def _session_side_effect(url: str, stop_event=None):
            nonlocal calls
            calls += 1
            if calls == 1:
                raise pika.exceptions.AMQPConnectionError("temporary drop")
            stop_event.set()

        mock_session.side_effect = _session_side_effect
        start_consumers(stop_event=stop_event, max_reconnects=3)
        self.assertEqual(calls, 2)
