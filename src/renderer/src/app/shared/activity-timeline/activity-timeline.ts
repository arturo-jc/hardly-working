import { Component, input } from "@angular/core";
import { DatePipe } from "@angular/common";
import { TimelineModule } from "primeng/timeline";
import { Tooltip } from "primeng/tooltip";

import { kindMeta } from "../event-kind-options";
import {
  activityBucketLabel,
  activityRowTime,
  type ActivityRow,
} from "./activity-rows";
import type { EventKind } from "@shared/types/event";

@Component({
  selector: "app-activity-timeline",
  standalone: true,
  imports: [TimelineModule, Tooltip, DatePipe],
  templateUrl: "./activity-timeline.html",
})
export class ActivityTimeline {
  rows = input.required<ActivityRow[]>();

  iconFor(kind: EventKind): string {
    return kindMeta[kind].icon;
  }

  rowTime(row: ActivityRow): string {
    return activityRowTime(row);
  }

  bucketLabel(row: ActivityRow): string {
    return activityBucketLabel(row);
  }

  rowLabel(row: ActivityRow): string {
    if (row.rowKind === "bucket") return this.bucketLabel(row);

    switch (row.event.kind) {
      case "file_change":
        return pastTense(row.event.changeType) + " " + row.event.filename;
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
