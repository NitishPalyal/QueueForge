import { copyFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const backendRoot = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "..",
);

const source = path.join(
    backendRoot,
    "src",
    "benchmark",
    "fixtures",
    "test-image.jpg",
);

const destinationFolder = path.join(
    backendRoot,
    "dist",
    "src",
    "benchmark",
    "fixtures",
);

mkdirSync(destinationFolder, { recursive: true });

copyFileSync(
    source,
    path.join(destinationFolder, "test-image.jpg"),
);

console.log("Benchmark image fixture copied successfully.");