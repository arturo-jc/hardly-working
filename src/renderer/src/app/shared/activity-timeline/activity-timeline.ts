import { Component, input } from "@angular/core";
import { DatePipe } from "@angular/common";
import { RouterLink } from "@angular/router";
import { TimelineModule } from "primeng/timeline";
import { Tooltip } from "primeng/tooltip";

import { kindMeta } from "../event-kind-options";
import {
  activityBucketLabel,
  activityBucketObjectLabel,
  activityBucketVerb,
  activityRowTime,
  type ActivityRow,
} from "./activity-rows";
import type { EventKind } from "@shared/types/event";

@Component({
  selector: "app-activity-timeline",
  standalone: true,
  imports: [TimelineModule, Tooltip, DatePipe, RouterLink],
  templateUrl: "./activity-timeline.html",
})
export class ActivityTimeline {
  rows = input.required<ActivityRow[]>();
  projectId = input.required<number>();

  iconFor(kind: EventKind): string {
    return kindMeta[kind].icon;
  }

  rowTime(row: ActivityRow): string {
    return activityRowTime(row);
  }

  bucketLabel(row: ActivityRow): string {
    return activityBucketLabel(row);
  }

  bucketVerb(row: ActivityRow): string {
    return activityBucketVerb(row);
  }

  bucketObjectLabel(row: ActivityRow): string {
    return activityBucketObjectLabel(row);
  }

  bucketQueryParams(row: ActivityRow): Record<string, string> {
    if (row.rowKind !== "bucket") return {};
    const minute = row.events[0].time.slice(0, 16);
    return {
      kinds: row.eventKind,
      ...(row.eventKind === "file_change" && row.changeType
        ? { changeTypes: row.changeType }
        : {}),
      start: `${minute}:00.000Z`,
      end: `${minute}:59.999Z`,
    };
  }

  async openPath(path: string): Promise<void> {
    try {
      await window.api.system.openPath(path);
    } catch (error) {
      console.error(`Failed to open path: ${path}`, error);
    }
  }

  rowLabel(row: ActivityRow): string {
    if (row.rowKind === "bucket") return this.bucketLabel(row);

    switch (row.event.kind) {
      case "file_change":
        return (
          (row.event.changeType ? pastTense(row.event.changeType) : "changed") +
          " " +
          row.event.filename
        );
      case "website_visit":
        return "visited " + (row.event.name || row.event.url);
      case "commit":
        return "made a commit in " + row.event.repo;
    }
  }
}

function pastTense(changeType: "create" | "modify" | "delete"): string {
  switch (changeType) {
    case "create":
      return "created";
    case "modify":
      return "modified";
    case "delete":
      return "deleted";
  }
}
