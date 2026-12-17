import { Module, Global } from '@nestjs/common';
import * as admin from 'firebase-admin';

@Global()
@Module({
  providers: [
    {
      provide: 'FIRESTORE_INSTANCE',
      useFactory: () => {
        if (admin.apps.length === 0) {
          // Prefer Base64 JSON on external hosts (e.g., Render) to avoid newline escaping issues
          const encoded = process.env['FIREBASE_SERVICE_ACCOUNT_BASE64'];
          const raw = encoded
            ? (JSON.parse(Buffer.from(encoded, 'base64').toString('utf8')) as {
                project_id?: string;
                client_email?: string;
                private_key?: string;
              })
            : undefined;

          const projectId = raw?.project_id ?? process.env['FIREBASE_PROJECT_ID'];
          const clientEmail = raw?.client_email ?? process.env['FIREBASE_CLIENT_EMAIL'];
          const privateKey = (
            raw?.private_key ?? process.env['FIREBASE_PRIVATE_KEY']
          )?.replace(/\\n/g, '\n');

          if (!projectId || !clientEmail || !privateKey) {
            throw new Error(
              'Missing Firebase credentials: set FIREBASE_SERVICE_ACCOUNT_BASE64 or FIREBASE_PROJECT_ID/FIREBASE_CLIENT_EMAIL/FIREBASE_PRIVATE_KEY.'
            );
          }

          admin.initializeApp({
            credential: admin.credential.cert({ projectId, clientEmail, privateKey }),
          });
        }
        const firestore = admin.firestore();
        firestore.settings({ ignoreUndefinedProperties: true })
        return firestore;
      },
    },
  ],
  exports: ['FIRESTORE_INSTANCE'],
})
export class FirestoreModule { }