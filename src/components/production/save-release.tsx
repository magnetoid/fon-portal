"use client";

import { releaseFile, type Release } from "@/data/production";
import { downloadFile } from "@/data/csv";

export const SaveRelease = ({ r, episode }: { r: Release; episode: string }) => <button type="button" className="text-button" onClick={() => downloadFile(`${episode} timetable ${r.n}`, "html", "text/html", releaseFile(r, episode))}>Save version {r.n} for use without a network</button>;
