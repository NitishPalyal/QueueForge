import configKeys from "./config/config.keys.ts";
import express from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import authRouter from "./auth/auth.routes.ts";
import batchJobRouter from "./batchJob/batchJob.routes.ts";
import jobRouter from "./job/job.routes.ts";
import benchmarkRouter from "./benchmark/benchmark.routes.ts";
import { errorHandler } from "./shared/error.middleware.ts";

const app = express();
app.set("trust proxy", 1);

app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());
app.use(
  cors({
    origin: configKeys.FRONTEND_URL || "http://localhost:5173",
    credentials: true,
    methods: ["GET", "POST", "PUT", "DELETE"],
  }),
);
app.use(express.json());

// Health check
app.get("/health", (req, res) => res.json({ status: "ok" }));

// Routes
app.use("/api/auth/", authRouter);
app.use("/api/job/", jobRouter);
app.use("/api/batchJob/", batchJobRouter);
app.use("/api/benchmark/", benchmarkRouter);

// Keep this after all routes so it can format errors from routes and middleware.
app.use(errorHandler);

export default app;
