import { Component, input } from "@angular/core";
import { DatePipe } from "@angular/common";
import { TimelineModule } from "primeng/timeline";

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
  imports: [TimelineModule, DatePipe],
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
}
