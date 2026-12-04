import { initializeApp } from "firebase-admin/app";
import {setGlobalOptions} from "firebase-functions";
import { onRequest } from "firebase-functions/https";
import app from "./express/express";
import { onDocumentCreated, onDocumentDeleted, onDocumentUpdated } from "firebase-functions/firestore";
import { createdRetailHandler } from "./request-handler/retail/created-retail";
import { updateRetailHandler } from "./request-handler/retail/update-retail";
import { deleteRetailHandler } from "./request-handler/retail/delete-retail";

initializeApp();

setGlobalOptions({ maxInstances: 10 });

exports.api = onRequest(app);

exports.createRetailor = onDocumentCreated("retail/{retailorId}", createdRetailHandler);
exports.updateRetailor = onDocumentUpdated("retail/{retailorId}", updateRetailHandler);
exports.updateRetailor = onDocumentDeleted("retail/{retailorId}", deleteRetailHandler);

exports.ping = onRequest((req, res) => {
    console.log("Ping received");
    res.status(200).send("pong");
});