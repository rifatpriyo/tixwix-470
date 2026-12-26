import "server-only";
import type {
  ContinueComplaintInput,
  DecideComplaintInput,
  OpenComplaintInput,
} from "@/lib/complaint-schemas";
import type { ComplaintList } from "@/lib/complaints";
import type { Viewer } from "@/lib/domain";
import { AppError } from "@/lib/errors";
import { AftercareRepository } from "@/repositories/aftercare";
import { requireRole } from "@/services/authorization";
import type { pageContext } from "@/services/context";
import { readiness } from "@/services/readiness";

/** What comes after a purchase: complaints about it, and the points it earned. */
export class AftercareService {
  constructor(
    private readonly repository: AftercareRepository,
    private readonly viewer: Viewer,
  ) {}

  bookingComplaints(booking: string) {
    requireRole(this.viewer, "customer");
    return this.repository.bookingComplaints(booking);
  }
  openComplaint(booking: string, input: OpenComplaintInput) {
    requireRole(this.viewer, "customer");
    return this.repository.openComplaint(booking, input);
  }
  continueComplaint(id: string, input: ContinueComplaintInput) {
    requireRole(this.viewer, "customer");
    return this.repository.continueComplaint(id, input);
  }
  hostComplaints(page: number) {
    requireRole(this.viewer, "host");
    return this.repository.hostComplaints(page);
  }
  answerComplaint(id: string, body: string) {
    requireRole(this.viewer, "host");
    return this.repository.answerComplaint(id, body);
  }
  complaintQueue(list: ComplaintList, page: number) {
    requireRole(this.viewer, "admin");
    return this.repository.complaintQueue(list, page);
  }
  decideComplaint(id: string, input: DecideComplaintInput) {
    requireRole(this.viewer, "admin");
    return this.repository.decideComplaint(id, input);
  }
  applyPoints(booking: string, points: number) {
    requireRole(this.viewer, "customer");
    return this.repository.applyPoints(booking, points);
  }
  myPoints(page: number) {
    requireRole(this.viewer, "customer");
    return this.repository.myPoints(page);
  }
}

/** Null on a database without the migration, whose pages leave these parts out. */
export const unlessMissing = <T>(answer: Promise<T>): Promise<T | null> =>
  answer.catch((error: unknown) => {
    if (error instanceof AppError && error.code === "AFTERCARE_UNAVAILABLE")
      return null;
    throw error;
  });

const ready = readiness();
/** Whether the menu shows the pages about complaints and points. */
export const showsAftercare = async (
  context: Awaited<ReturnType<typeof pageContext>>,
) => !!context && ready(() => new AftercareRepository(context.db).ready());
