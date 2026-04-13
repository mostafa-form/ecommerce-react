const functions = require('firebase-functions');
const admin = require('firebase-admin');

admin.initializeApp();

exports.lowercaseProductName = functions.firestore.document('/products/{documentId}')
    .onCreate(async (snap, context) => {
        if (!snap.exists) {
            functions.logger.warn('Snapshot does not exist', context.params.documentId);
            return null;
        }

        const data = snap.data() || {};
        const name = data.name;

        functions.logger.log('Lowercasing product name', context.params.documentId, name);

        if (!name || typeof name !== 'string') {
            functions.logger.warn('Product name is missing or not a string', context.params.documentId);
            return null;
        }

        const lowercaseName = name.toLowerCase();

        try {
            // Use merge to avoid overwriting other fields
            await snap.ref.set({ name_lower: lowercaseName }, { merge: true });
            return null;
        } catch (err) {
            functions.logger.error('Failed to set name_lower', context.params.documentId, err);
            throw err;
        }
    });
