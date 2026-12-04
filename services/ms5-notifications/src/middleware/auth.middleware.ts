import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { Request, Response, NextFunction } from 'express';
import { requireAuth } from '@forsa/common';
import { config } from '../config/env';

let cachedMiddleware: ReturnType<typeof requireAuth> | null = null;

function loadPublicKey(): string {
  const envKey = process.env.JWT_PUBLIC_KEY?.replace(/\\n/g, '\n');
  if (envKey) {
    return envKey;
  }

  const configuredPath = process.env.JWT_PUBLIC_KEY_PATH || config.jwtPublicKeyPath;
  if (configuredPath) {
    const candidates = [
      path.resolve(configuredPath),
      path.resolve(process.cwd(), configuredPath),
    ];
    for (const candidate of candidates) {
      if (fs.existsSync(candidate)) {
        return fs.readFileSync(candidate, 'utf8');
      }
    }
    throw new Error(`[MS5-Auth] Clé publique JWT introuvable : ${configuredPath}`);
  }

  if (config.jwtPublicKey) {
    return config.jwtPublicKey;
  }

  if (config.isProduction) {
    throw new Error('[MS5-Auth] JWT_PUBLIC_KEY ou JWT_PUBLIC_KEY_PATH est obligatoire en production.');
  }

  const { publicKey } = crypto.generateKeyPairSync('rsa', {
    modulusLength: 2048,
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });
  console.warn('[MS5-Auth] Aucune clé publique JWT configurée : paire éphémère générée (dev/test uniquement).');
  return publicKey;
}

function getMiddleware(): ReturnType<typeof requireAuth> {
  if (!cachedMiddleware) {
    cachedMiddleware = requireAuth(loadPublicKey());
  }
  return cachedMiddleware;
}

export const authenticate = (req: Request, res: Response, next: NextFunction): void => {
  getMiddleware()(req, res, next);
};
