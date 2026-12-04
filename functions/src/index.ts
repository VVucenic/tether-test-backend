import { initializeApp } from "firebase-admin/app";
import {setGlobalOptions} from "firebase-functions";
import { onRequest } from "firebase-functions/https";
import app from "./express/express";

initializeApp();

setGlobalOptions({ maxInstances: 10 });

exports.api = onRequest(app);

exports.ping = onRequest((req, res) => {
    console.log("Ping received");
    res.status(200).send("pong");
});