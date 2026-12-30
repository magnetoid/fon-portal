import { beforeEach } from "vitest";
import { resetPickedEpisode } from "@/data/last-opened-store";

// The picked episode stays after a reload, so it would also stay for the next test.
beforeEach(() => resetPickedEpisode());
