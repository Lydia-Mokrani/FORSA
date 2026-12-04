export type EmailTemplate =
  | 'verify'
  | 'recovery'
  | 'phone-changed'
  | 'phone-change-pending'
  | 'reservation-created'
  | 'reservation-accepted'
  | 'reservation-refused'
  | 'reservation-cancelled'
  | 'reservation-picked-up'
  | 'reservation-expired'
  | 'merchant-reservation-created'
  | 'merchant-reservation-cancelled'
  | 'merchant-approved'
  | 'merchant-rejected'
  | 'merchant-suspended'
  | 'merchant-reactivated'
  | 'offer-date-verified'
  | 'offer-manual-review'
  | 'offer-date-rejected';

export interface SendEmailOptions {
  to: string;
  template: EmailTemplate;
  locale?: 'fr' | 'ar' | string;
  data?: {
    code?: string;
    delayHours?: number;
    [key: string]: any;
  };
  code?: string;
  delayHours?: number;
}

export interface IEmailSender {
  send(options: SendEmailOptions): Promise<boolean>;
  sendEmail(options: SendEmailOptions): Promise<void>;
}
