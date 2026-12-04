import 'dotenv/config';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import { prisma } from '../src/config/prisma';

const contactSchema = z.object({
  userId: z.string().uuid(),
  email: z.string().email().nullable(),
  role: z.string().min(1),
  fullName: z.string().min(1).nullable().optional(),
});

const shopSchema = z
  .object({
    shopId: z.string().uuid(),
    userId: z.string().uuid().optional(),
    merchantId: z.string().uuid().optional(),
    name: z.string().min(1),
  })
  .refine((data) => Boolean(data.userId || data.merchantId), {
    message: 'userId ou merchantId requis.',
  });

const contactsFileSchema = z.array(contactSchema);
const shopsFileSchema = z.array(shopSchema);

type ContactInput = z.infer<typeof contactSchema>;
type ShopInput = z.infer<typeof shopSchema>;

async function loadJson<T>(filePath: string, schema: z.ZodType<T>): Promise<T> {
  const raw = await readFile(filePath, 'utf8');
  const parsed = JSON.parse(raw);
  const result = schema.safeParse(parsed);
  if (!result.success) {
    const fields = result.error.issues
      .map((issue) => issue.path.join('.'))
      .filter(Boolean)
      .join(', ');
    throw new Error(`Données invalides dans ${path.basename(filePath)} (champs: ${fields}).`);
  }
  return result.data;
}

function readOption(name: string): string | undefined {
  const index = process.argv.indexOf(`--${name}`);
  if (index === -1) return undefined;
  const value = process.argv[index + 1];
  if (!value || value.startsWith('--')) {
    throw new Error(`Option --${name} nécessite un chemin de fichier.`);
  }
  return value;
}

function printUsage(): void {
  console.log(
    [
      'Usage: tsx scripts/seed-contacts.ts [--contacts <fichier>] [--shops <fichier>]',
      '',
      'Fichiers par défaut :',
      '  scripts/contacts.json  (tableau de { userId, email, role, fullName? })',
      '  scripts/shops.json     (tableau de { shopId, userId|merchantId, name })',
      '',
      'Les écritures sont des upserts : le script peut être relancé sans doublon.',
    ].join('\n')
  );
}

async function seed(contacts: ContactInput[], shops: ShopInput[]): Promise<void> {
  await prisma.$transaction(async (tx) => {
    for (const contact of contacts) {
      const update: { email: string | null; role: string; fullName?: string | null } = {
        email: contact.email,
        role: contact.role,
      };
      if (contact.fullName !== undefined) {
        update.fullName = contact.fullName;
      }

      await tx.contact.upsert({
        where: { userId: contact.userId },
        create: {
          userId: contact.userId,
          email: contact.email,
          fullName: contact.fullName ?? null,
          role: contact.role,
        },
        update,
      });
    }

    for (const shop of shops) {
      const ownerId = shop.userId ?? shop.merchantId;
      if (!ownerId) {
        throw new Error(`Boutique ${shop.shopId} sans propriétaire.`);
      }

      await tx.shop.upsert({
        where: { shopId: shop.shopId },
        create: { shopId: shop.shopId, userId: ownerId, name: shop.name },
        update: { userId: ownerId, name: shop.name },
      });
    }
  });

  console.log(`[Seed] ${contacts.length} contact(s) et ${shops.length} boutique(s) upsertés.`);
}

async function main(): Promise<void> {
  if (process.argv.includes('--help') || process.argv.includes('-h')) {
    printUsage();
    return;
  }

  const contactsPath = path.resolve(process.cwd(), readOption('contacts') ?? 'scripts/contacts.json');
  const shopsPath = path.resolve(process.cwd(), readOption('shops') ?? 'scripts/shops.json');

  const [contacts, shops] = await Promise.all([
    loadJson(contactsPath, contactsFileSchema),
    loadJson(shopsPath, shopsFileSchema),
  ]);

  await seed(contacts, shops);
}

main()
  .catch((error: unknown) => {
    const message = error instanceof Error ? error.message : 'Erreur inconnue.';
    console.error(`[Seed] Échec : ${message}`);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
