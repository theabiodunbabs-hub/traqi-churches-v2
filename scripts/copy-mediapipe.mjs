// Copies MediaPipe's selfie segmentation (Apache-2.0) into public/, so photos can be cut out in the browser
// without calling any outside service. Runs before dev and build.
import { cpSync, existsSync, mkdirSync } from "node:fs";
const from = "node_modules/@mediapipe/selfie_segmentation", to = "public/mediapipe/selfie";
if (existsSync(from)) { mkdirSync(to, { recursive: true }); cpSync(from, to, { recursive: true }); }
