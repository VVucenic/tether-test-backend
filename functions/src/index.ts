import { initializeApp } from "firebase-admin/app";
import { setGlobalOptions } from "firebase-functions";
import { onRequest } from "firebase-functions/https";
import app from "./express/express";
import { onDocumentCreated, onDocumentDeleted, onDocumentUpdated } from "firebase-functions/firestore";
import { createdRetailHandler } from "./request-handler/retail/created-retail";
import { updateRetailHandler } from "./request-handler/retail/update-retail";
import { deleteRetailHandler } from "./request-handler/retail/delete-retail";
import { defineSecret } from "firebase-functions/params";

const seedKey = defineSecret('SEED_KEY');

initializeApp();

setGlobalOptions({ maxInstances: 10 });

exports.api = onRequest({ secrets: [seedKey] }, app);

exports.createRetailor = onDocumentCreated("retail/{retailorId}", createdRetailHandler);
exports.updateRetailor = onDocumentUpdated("retail/{retailorId}", updateRetailHandler);
exports.deleteRetailor = onDocumentDeleted("retail/{retailorId}", deleteRetailHandler);

exports.ping = onRequest((req, res) => {
  console.log("Ping received");
  res.status(200).send("pong");
});
