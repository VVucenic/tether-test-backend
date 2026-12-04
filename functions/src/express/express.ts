import express from "express";
import userRouter from "./router/user";

const app = express();

app.use("/user", userRouter);

app.get("/ping", (req, res) => {
    console.log("Ping received");
    res.status(200).send("pong");
});

export default app;