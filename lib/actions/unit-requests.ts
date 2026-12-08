"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { auth } from "@/lib/auth";
import { actionFail, actionOk, type ActionResult } from "@/lib/actions/result";
import { resolveCsAgentScope } from "@/lib/auth/cs-agent-scope";
import { prisma, basePrisma, activeUnitWhere } from "@/lib/prisma";
import {
  mapUnitRowToRequestPickerOption,
  resolvePrimaryClientId,
  unitMatchesRequestPickerSearchQuery,
  unitWhereVisibleForRequestUnitPicker,
  type UnitRequestPickerOption,
} from "@/lib/units/unit-request-search";
import { recordRequestAuditEvent } from "@/lib/requests/audit";
import { seedArchiveCheckItemsForRequest } from "@/lib/archive-check/seed-items";
import { unitIncludeForArchiveSeed } from "@/lib/archive-check/queries";
import { mapUnitToOperationsProgressInput } from "@/lib/operations/map-unit-to-progress-input";
import { isBulkArchiveCheckParent } from "@/lib/archive-check/permissions";
import {
  OPEN_ARCHIVE_CHECK_STATUSES,
} from "@/lib/archive-check/open-request";
import {
  canAddRequestComment,
  canCancelRequest,
  canCreateUnitRequest,
  canDeleteRequest,
  canEditDraftRequest,
  canManageOpenRequestContent,
  canManageRequestAttachment,
  canUploadRequestAttachment,
  canViewUnitRequest,
  userCanApproveAtCurrentStep,
  userCanRejectAtCurrentStep,
} from "@/lib/requests/permissions.server";
import {
  advanceAfterApproval,
  buildSubmitState,
  computeDefaultDueDate,
  engineeringKindForRequestType,
} from "@/lib/requests/workflow-helpers";
import { recordUnitEngineeringApproval } from "@/lib/workflow/engineering-approval-log";
import { getOrgStaffAvailability } from "@/lib/requests/org-staff.server";
import {
  buildRequestAttachmentStoredFilename,
  isAllowedRequestAttachmentMime,
  REQUEST_ATTACHMENT_MAX_BYTES,
  writeRequestAttachmentFile,
} from "@/lib/uploads/request-attachment-storage";
import { ArchiveFileKind, ArchiveFileRequestPriority, UnitRequestType, type Prisma, type Role } from "@prisma/client";

const createSchema = z.object({
  unitId: z.string().min(1),
  type: z.nativeEnum(UnitRequestType),
  description: z.string().max(4000).optional(),
  dueDate: z.string().optional(),
  linkedSwapTargetUnitId: z.string().optional(),
  projectId: z.string().optional(),
  archiveFileKinds: z.array(z.nativeEnum(ArchiveFileKind)).optional(),
  archiveDocumentKinds: z.array(z.nativeEnum(ArchiveFileKind)).optional(),
  archiveFilePriority: z.nativeEnum(ArchiveFileRequestPriority).optional(),
});

const idSchema = z.object({
  requestId: z.string().min(1),
});

const commentSchema = idSchema.extend({
  body: z.string().min(1).max(2000),
});

const descriptionSchema = idSchema.extend({
  description: z.string().max(4000),
});

const attachmentIdSchema = idSchema.extend({
  attachmentId: z.string().min(1),
});

const decisionSchema = idSchema.extend({
  note: z.string().max(2000).optional(),
});

const deleteSchema = idSchema.extend({
  reason: z.string().max(500).optional(),
});

async function loadRequestContext(requestId: string) {
  return prisma.unitRequest.findUnique({
    where: { id: requestId },
    include: {
      unit: {
        include: {
          project: true,
          client: true,
          contractWorkflow: true,
          finishing: true,
        },
      },
      requestedBy: { select: { id: true, name: true } },
      comments: {
        orderBy: { createdAt: "asc" },
        include: { author: { select: { id: true, name: true } } },
      },
      attachments: {
        where: { removedAt: null },
        orderBy: { createdAt: "asc" },
      },
      auditEvents: {
        orderBy: { createdAt: "desc" },
        take: 100,
        include: { user: { select: { id: true, name: true } } },
      },
      archiveFileItems: { orderBy: { createdAt: "asc" } },
    },
  });
}

function parseDueDate(value: string | undefined): Date | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

const unitPickerInclude = {
  project: { select: { name: true } },
  client: { select: { name: true } },
  unitClients: {
    orderBy: [{ role: "asc" as const }, { position: "asc" as const }],
    select: { role: true, client: { select: { name: true } } },
  },
};

async function loadActiveUnitForRequest(unitId: string) {
  return prisma.unit.findUnique({
    where: { id: unitId },
    select: {
      id: true,
      clientId: true,
      deletedAt: true,
      unitClients: {
        where: { role: "PRIMARY" },
        take: 1,
        select: { role: true, clientId: true },
      },
    },
  });
}

function buildRequestPickerWhere(input: {
  role: Role;
  trimmedQuery: string;
  excludeUnitId?: string;
}) {
  const andClauses: Prisma.UnitWhereInput[] = [
    unitWhereVisibleForRequestUnitPicker(input.role),
    unitMatchesRequestPickerSearchQuery(input.trimmedQuery),
  ];
  const excluded = input.excludeUnitId?.trim();
  if (excluded) {
    andClauses.push({ id: { not: excluded } });
  }
  return activeUnitWhere({ AND: andClauses });
}

export async function searchUnitsForRequestPickerAction(
  query: string,
  excludeUnitId?: string
): Promise<UnitRequestPickerOption[]> {
  const session = await auth();
  if (!session?.user || !canCreateUnitRequest(session.user.role)) {
    return [];
  }

  const trimmed = query.trim();
  if (trimmed.length < 2) return [];

  const units = await prisma.unit.findMany({
    where: buildRequestPickerWhere({
      role: session.user.role,
      trimmedQuery: trimmed,
      excludeUnitId,
    }),
    include: unitPickerInclude,
    take: 12,
    orderBy: [{ project: { name: "asc" } }, { unitCode: "asc" }],
  });

  return units.map(mapUnitRowToRequestPickerOption);
}

export async function resolveUnitForRequestPickerAction(
  unitId: string,
  excludeUnitId?: string
): Promise<UnitRequestPickerOption | null> {
  const session = await auth();
  if (!session?.user || !canCreateUnitRequest(session.user.role)) {
    return null;
  }

  const trimmed = unitId.trim();
  if (!trimmed) return null;
  if (excludeUnitId?.trim() === trimmed) return null;

  const unit = await prisma.unit.findFirst({
    where: activeUnitWhere({
      id: trimmed,
      ...unitWhereVisibleForRequestUnitPicker(session.user.role),
    }),
    include: unitPickerInclude,
  });

  if (!unit) return null;
  return mapUnitRowToRequestPickerOption(unit);
}

function revalidateUnitPath(unitId: string | null | undefined) {
  if (unitId) revalidatePath(`/units/${unitId}`);
}

async function unitHasOpenArchiveCheck(unitId: string): Promise<boolean> {
  const existing = await prisma.unitRequest.findFirst({
    where: {
      unitId,
      type: "ARCHIVE_CHECK",
      status: { in: OPEN_ARCHIVE_CHECK_STATUSES },
      deletedAt: null,
    },
    select: { id: true },
  });
  return existing != null;
}

export async function createUnitRequestAction(
  input: z.input<typeof createSchema>
): Promise<
  | { success: true; id: string }
  | { success: false; error: string }
> {
  const session = await auth();
  if (!session?.user || !canCreateUnitRequest(session.user.role)) {
    return { success: false as const, error: "Unauthorized" };
  }

  const parsed = createSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false as const, error: parsed.error.issues[0]?.message ?? "Invalid input" };
  }

  const unit = await loadActiveUnitForRequest(parsed.data.unitId);
  if (!unit || unit.deletedAt) {
    return { success: false as const, error: "Unit not found" };
  }

  if (parsed.data.type === "UNIT_SWAP") {
    const targetId = parsed.data.linkedSwapTargetUnitId?.trim();
    if (!targetId) {
      return {
        success: false as const,
        error: "Target unit is required for unit swap requests",
      };
    }
    if (targetId === unit.id) {
      return {
        success: false as const,
        error: "Target unit must be different from the source unit",
      };
    }
    const targetUnit = await loadActiveUnitForRequest(targetId);
    if (!targetUnit || targetUnit.deletedAt) {
      return { success: false as const, error: "Target unit not found" };
    }
  }

  if (parsed.data.type === "ARCHIVE_CHECK") {
    if (await unitHasOpenArchiveCheck(unit.id)) {
      return {
        success: false as const,
        error: "A contract papers check is already open for this unit",
      };
    }
  }

  if (parsed.data.type === "ARCHIVE_FILE_REQUEST") {
    const kinds = parsed.data.archiveFileKinds ?? [];
    if (kinds.length === 0) {
      return {
        success: false as const,
        error: "Select at least one archive file type",
      };
    }
    if (!parsed.data.archiveFilePriority) {
      return {
        success: false as const,
        error: "Priority is required",
      };
    }
  }

  if (parsed.data.type === "ARCHIVE_CHECK") {
    const kinds = parsed.data.archiveDocumentKinds ?? [];
    if (kinds.length === 0) {
      return {
        success: false as const,
        error: "Select at least one document for the archive check",
      };
    }
  }

  const submit = buildSubmitState(parsed.data.type);
  const dueDate =
    parseDueDate(parsed.data.dueDate) ?? computeDefaultDueDate(new Date());

  const created = await prisma.unitRequest.create({
    data: {
      type: parsed.data.type,
      unitId: unit.id,
      clientId: resolvePrimaryClientId(unit),
      requestedById: session.user.id,
      status: "DRAFT",
      description: parsed.data.description?.trim() || null,
      dueDate,
      linkedSwapTargetUnitId: parsed.data.linkedSwapTargetUnitId ?? null,
      currentStepIndex: submit.currentStepIndex,
      currentApproverKind: submit.currentApproverKind,
      unitCycleStageKey: submit.unitCycleStageKey,
      archiveFilePriority:
        parsed.data.type === "ARCHIVE_FILE_REQUEST"
          ? parsed.data.archiveFilePriority
          : null,
      requestedArchiveDocumentKinds:
        parsed.data.type === "ARCHIVE_CHECK"
          ? [...new Set(parsed.data.archiveDocumentKinds ?? [])]
          : parsed.data.type === "ARCHIVE_FILE_REQUEST"
            ? [...new Set(parsed.data.archiveFileKinds ?? [])]
            : [],
    },
  });

  if (parsed.data.type === "ARCHIVE_FILE_REQUEST") {
    const kinds = [...new Set(parsed.data.archiveFileKinds ?? [])];
    await prisma.archiveFileRequestItem.createMany({
      data: kinds.map((fileKind) => ({
        unitRequestId: created.id,
        fileKind,
      })),
    });
  }

  if (parsed.data.type === "ARCHIVE_CHECK") {
    const unitRow = await prisma.unit.findFirst({
      where: activeUnitWhere({ id: unit.id }),
      include: unitIncludeForArchiveSeed,
    });
    if (unitRow) {
      await seedArchiveCheckItemsForRequest({
        prisma,
        unitRequestId: created.id,
        progressInput: mapUnitToOperationsProgressInput(unitRow),
      });
    }
  }

  await recordRequestAuditEvent({
    requestId: created.id,
    userId: session.user.id,
    action: "created",
    details: {
      type: created.type,
      requestedArchiveDocumentKinds:
        parsed.data.type === "ARCHIVE_CHECK" ||
        parsed.data.type === "ARCHIVE_FILE_REQUEST"
          ? created.requestedArchiveDocumentKinds
          : undefined,
    },
  });

  revalidatePath("/requests");
  revalidatePath(`/units/${unit.id}`);
  return { success: true as const, id: created.id };
}

export async function submitUnitRequestAction(
  input: z.input<typeof idSchema>
): Promise<ActionResult> {
  const session = await auth();
  if (!session?.user) return actionFail("Unauthorized");

  const parsed = idSchema.safeParse(input);
  if (!parsed.success) return actionFail("Invalid input");

  const request = await prisma.unitRequest.findUnique({
    where: { id: parsed.data.requestId },
  });
  if (!request) return actionFail("Request not found");
  if (request.status !== "DRAFT") return actionFail("Request is not a draft");

  if (
    !canEditDraftRequest({
      role: session.user.role,
      userId: session.user.id,
      requestedById: request.requestedById,
    })
  ) {
    return actionFail("Unauthorized");
  }

  const submit = buildSubmitState(request.type);
  const now = new Date();

  const childIds =
    isBulkArchiveCheckParent({
      type: request.type,
      bulkProjectId: request.bulkProjectId,
      parentRequestId: request.parentRequestId,
    })
      ? (
          await prisma.unitRequest.findMany({
            where: { parentRequestId: request.id },
            select: { id: true },
          })
        ).map((row) => row.id)
      : [];

  await prisma.$transaction(async (tx) => {
    await tx.unitRequest.update({
      where: { id: request.id },
      data: {
        status: "PENDING",
        submittedAt: now,
        currentStepIndex: submit.currentStepIndex,
        currentApproverKind: submit.currentApproverKind,
        dueDate: request.dueDate ?? computeDefaultDueDate(now),
        unitCycleStageKey: isBulkArchiveCheckParent({
          type: request.type,
          bulkProjectId: request.bulkProjectId,
          parentRequestId: request.parentRequestId,
        })
          ? null
          : request.unitCycleStageKey ?? submit.unitCycleStageKey,
      },
    });

    if (childIds.length > 0) {
      await tx.unitRequest.updateMany({
        where: { id: { in: childIds } },
        data: {
          status: "PENDING",
          submittedAt: now,
          currentStepIndex: submit.currentStepIndex,
          currentApproverKind: submit.currentApproverKind,
          dueDate: request.dueDate ?? computeDefaultDueDate(now),
        },
      });
    }
  });

  await recordRequestAuditEvent({
    requestId: request.id,
    userId: session.user.id,
    action: "submitted",
  });

  revalidatePath("/requests");
  revalidateUnitPath(request.unitId);
  revalidatePath(`/requests/${request.id}`);
  if (request.type === "ARCHIVE_FILE_REQUEST") {
    revalidatePath("/operations/requests");
  }
  if (childIds.length > 0) {
    const childUnits = await prisma.unitRequest.findMany({
      where: { id: { in: childIds } },
      select: { unitId: true },
    });
    for (const child of childUnits) {
      revalidateUnitPath(child.unitId);
    }
  }
  return actionOk(undefined);
}

export async function approveUnitRequestStepAction(
  input: z.input<typeof decisionSchema>
): Promise<ActionResult> {
  const session = await auth();
  if (!session?.user) return actionFail("Unauthorized");

  const parsed = decisionSchema.safeParse(input);
  if (!parsed.success) return actionFail("Invalid input");

  const request = await prisma.unitRequest.findUnique({
    where: { id: parsed.data.requestId },
    include: { unit: { select: { agentId: true } } },
  });
  if (!request) return actionFail("Request not found");
  if (request.status !== "PENDING") return actionFail("Request is not pending");

  const staff = await getOrgStaffAvailability(basePrisma);

  if (
    !userCanApproveAtCurrentStep({
      role: session.user.role,
      request,
      staff,
    })
  ) {
    return actionFail("Unauthorized");
  }

  const advance = advanceAfterApproval({
    type: request.type,
    currentStepIndex: request.currentStepIndex,
  });

  const now = new Date();
  let engineeringApprovalId = request.engineeringApprovalId;

  const engKind = engineeringKindForRequestType(request.type);
  if (engKind && !engineeringApprovalId && request.unitId) {
    const approval = await recordUnitEngineeringApproval({
      unitId: request.unitId,
      approvedById: session.user.id,
      kind: engKind,
      summary: parsed.data.note?.trim() || request.description,
      payload: { unitRequestId: request.id, type: request.type },
    });
    engineeringApprovalId = approval.id;
  }

  if (advance.done) {
    await prisma.unitRequest.update({
      where: { id: request.id },
      data: {
        status: "APPROVED",
        resolvedAt: now,
        resolvedById: session.user.id,
        currentApproverKind: null,
        engineeringApprovalId,
      },
    });
    await recordRequestAuditEvent({
      requestId: request.id,
      userId: session.user.id,
      action: "approved",
      details: { note: parsed.data.note ?? null, final: true },
    });
  } else {
    await prisma.unitRequest.update({
      where: { id: request.id },
      data: {
        currentStepIndex: advance.nextStepIndex,
        currentApproverKind: advance.nextApproverKind,
        engineeringApprovalId,
      },
    });
    await recordRequestAuditEvent({
      requestId: request.id,
      userId: session.user.id,
      action: "step_approved",
      details: {
        note: parsed.data.note ?? null,
        stepIndex: request.currentStepIndex,
        nextStepIndex: advance.nextStepIndex,
      },
    });
  }

  revalidatePath("/requests");
  revalidateUnitPath(request.unitId);
  revalidatePath(`/requests/${request.id}`);
  return actionOk(undefined);
}

export async function rejectUnitRequestAction(
  input: z.input<typeof decisionSchema>
): Promise<ActionResult> {
  const session = await auth();
  if (!session?.user) return actionFail("Unauthorized");

  const parsed = decisionSchema.safeParse(input);
  if (!parsed.success) return actionFail("Invalid input");

  const request = await prisma.unitRequest.findUnique({
    where: { id: parsed.data.requestId },
    include: { unit: { select: { agentId: true } } },
  });
  if (!request) return actionFail("Request not found");
  if (request.status !== "PENDING") return actionFail("Request is not pending");

  const staff = await getOrgStaffAvailability(basePrisma);

  if (
    !userCanRejectAtCurrentStep({
      role: session.user.role,
      request,
      staff,
    })
  ) {
    return actionFail("Unauthorized");
  }

  await prisma.unitRequest.update({
    where: { id: request.id },
    data: {
      status: "REJECTED",
      resolvedAt: new Date(),
      resolvedById: session.user.id,
      currentApproverKind: null,
    },
  });

  await recordRequestAuditEvent({
    requestId: request.id,
    userId: session.user.id,
    action: "rejected",
    details: { note: parsed.data.note ?? null },
  });

  revalidatePath("/requests");
  revalidateUnitPath(request.unitId);
  revalidatePath(`/requests/${request.id}`);
  return actionOk(undefined);
}

export async function cancelUnitRequestAction(
  input: z.input<typeof idSchema>
): Promise<ActionResult> {
  const session = await auth();
  if (!session?.user) return actionFail("Unauthorized");

  const parsed = idSchema.safeParse(input);
  if (!parsed.success) return actionFail("Invalid input");

  const request = await prisma.unitRequest.findUnique({
    where: { id: parsed.data.requestId },
  });
  if (!request) return actionFail("Request not found");

  if (
    !canCancelRequest({
      role: session.user.role,
      userId: session.user.id,
      requestedById: request.requestedById,
      status: request.status,
    })
  ) {
    return actionFail("Unauthorized");
  }

  await prisma.unitRequest.update({
    where: { id: request.id },
    data: {
      status: "CANCELLED",
      resolvedAt: new Date(),
      resolvedById: session.user.id,
      currentApproverKind: null,
    },
  });

  await recordRequestAuditEvent({
    requestId: request.id,
    userId: session.user.id,
    action: "cancelled",
  });

  revalidatePath("/requests");
  revalidateUnitPath(request.unitId);
  revalidatePath(`/requests/${request.id}`);
  return actionOk(undefined);
}

export async function deleteUnitRequestAction(
  input: z.input<typeof deleteSchema>
): Promise<ActionResult> {
  const session = await auth();
  if (!session?.user) return actionFail("Unauthorized");

  const parsed = deleteSchema.safeParse(input);
  if (!parsed.success) return actionFail("Invalid input");

  const request = await prisma.unitRequest.findUnique({
    where: { id: parsed.data.requestId },
    include: {
      archiveCheckGapTasks: { select: { id: true } },
      officialDocumentTextDrafts: { select: { id: true } },
    },
  });
  if (!request) return actionFail("Request not found");
  if (request.deletedAt) return actionFail("Request already deleted");

  if (
    !canDeleteRequest({
      role: session.user.role,
      userId: session.user.id,
      requestedById: request.requestedById,
      status: request.status,
    })
  ) {
    return actionFail("Unauthorized");
  }

  const now = new Date();

  await prisma.$transaction(async (tx) => {
    await tx.unitRequest.update({
      where: { id: request.id },
      data: {
        deletedAt: now,
        deletedById: session.user!.id,
        deleteReason: parsed.data.reason?.trim() || null,
        currentApproverKind: null,
      },
    });

    if (request.archiveCheckGapTasks.length > 0) {
      await tx.archiveCheckGapTask.updateMany({
        where: { unitRequestId: request.id },
        data: { status: "COMPLETED", completedAt: now, completedById: session.user!.id },
      });
    }

    if (request.officialDocumentTextDrafts.length > 0) {
      await tx.officialDocumentTextDraft.deleteMany({
        where: { unitRequestId: request.id },
      });
    }

    await tx.requestAuditEvent.create({
      data: {
        requestId: request.id,
        userId: session.user!.id,
        action: "deleted",
        details: {
          reason: parsed.data.reason?.trim() || null,
          previousStatus: request.status,
        },
      },
    });
  });

  revalidatePath("/requests");
  revalidateUnitPath(request.unitId);
  revalidatePath(`/requests/${request.id}`);
  return actionOk(undefined);
}

export async function addUnitRequestCommentAction(
  input: z.input<typeof commentSchema>
): Promise<ActionResult> {
  const session = await auth();
  if (!session?.user) return actionFail("Unauthorized");

  const parsed = commentSchema.safeParse(input);
  if (!parsed.success) return actionFail("Invalid input");

  const request = await prisma.unitRequest.findUnique({
    where: { id: parsed.data.requestId },
    include: { unit: { select: { agentId: true } } },
  });
  if (!request) return actionFail("Request not found");

  const csScope =
    session.user.role === "CS_AGENT"
      ? await resolveCsAgentScope(session.user)
      : null;

  if (
    !canAddRequestComment({
      role: session.user.role,
      userId: session.user.id,
      request,
      unitAgentId: request.unit?.agentId ?? null,
      csScope,
    })
  ) {
    return actionFail("Unauthorized");
  }

  await prisma.requestComment.create({
    data: {
      requestId: request.id,
      authorId: session.user.id,
      body: parsed.data.body.trim(),
    },
  });

  await recordRequestAuditEvent({
    requestId: request.id,
    userId: session.user.id,
    action: "comment_added",
  });

  revalidatePath(`/requests/${request.id}`);
  return actionOk(undefined);
}

export async function uploadUnitRequestAttachmentAction(
  formData: FormData
): Promise<ActionResult> {
  const session = await auth();
  if (!session?.user) return actionFail("Unauthorized");

  const requestId = String(formData.get("requestId") ?? "");
  const file = formData.get("file");
  if (!requestId) return actionFail("Request is required");
  if (!(file instanceof File)) return actionFail("No file provided");

  const request = await prisma.unitRequest.findUnique({
    where: { id: requestId },
  });
  if (!request) return actionFail("Request not found");

  if (
    !canUploadRequestAttachment({
      role: session.user.role,
      userId: session.user.id,
      requestedById: request.requestedById,
      status: request.status,
      type: request.type,
    })
  ) {
    return actionFail("Unauthorized");
  }

  if (file.size === 0) return actionFail("File is empty");
  if (file.size > REQUEST_ATTACHMENT_MAX_BYTES) {
    return actionFail("File exceeds size limit");
  }
  if (!isAllowedRequestAttachmentMime(file.type)) {
    return actionFail("File type not allowed");
  }

  const storedName = buildRequestAttachmentStoredFilename(
    requestId,
    file.name
  );
  const bytes = Buffer.from(await file.arrayBuffer());
  await writeRequestAttachmentFile(storedName, bytes);

  await prisma.requestAttachment.create({
    data: {
      requestId,
      storedName,
      originalName: file.name,
      mimeType: file.type,
      sizeBytes: file.size,
      uploadedById: session.user.id,
    },
  });

  await recordRequestAuditEvent({
    requestId,
    userId: session.user.id,
    action: "attachment_added",
    details: { originalName: file.name },
  });

  revalidatePath(`/requests/${requestId}`);
  return actionOk(undefined);
}

export async function updateUnitRequestDescriptionAction(
  input: z.input<typeof descriptionSchema>
): Promise<ActionResult> {
  const session = await auth();
  if (!session?.user) return actionFail("Unauthorized");

  const parsed = descriptionSchema.safeParse(input);
  if (!parsed.success) return actionFail("Invalid input");

  const request = await prisma.unitRequest.findUnique({
    where: { id: parsed.data.requestId },
  });
  if (!request) return actionFail("Request not found");
  if (request.deletedAt) return actionFail("Request has been deleted");

  if (
    !canManageOpenRequestContent({
      role: session.user.role,
      userId: session.user.id,
      requestedById: request.requestedById,
      status: request.status,
      type: request.type,
    })
  ) {
    return actionFail("Unauthorized");
  }

  const nextDescription = parsed.data.description.trim();
  const previousDescription = request.description?.trim() ?? "";
  if (nextDescription === previousDescription) {
    return actionOk(undefined);
  }

  await prisma.unitRequest.update({
    where: { id: request.id },
    data: { description: nextDescription.length > 0 ? nextDescription : null },
  });

  await recordRequestAuditEvent({
    requestId: request.id,
    userId: session.user.id,
    action: "description_updated",
    details: {
      previousDescription: request.description,
      newDescription: nextDescription.length > 0 ? nextDescription : null,
    },
  });

  revalidatePath(`/requests/${request.id}`);
  revalidateUnitPath(request.unitId);
  return actionOk(undefined);
}

export async function removeUnitRequestAttachmentAction(
  input: z.input<typeof attachmentIdSchema>
): Promise<ActionResult> {
  const session = await auth();
  if (!session?.user) return actionFail("Unauthorized");

  const parsed = attachmentIdSchema.safeParse(input);
  if (!parsed.success) return actionFail("Invalid input");

  const attachment = await prisma.requestAttachment.findFirst({
    where: {
      id: parsed.data.attachmentId,
      requestId: parsed.data.requestId,
      removedAt: null,
    },
    include: { request: true },
  });
  if (!attachment) return actionFail("Attachment not found");

  if (
    !canManageRequestAttachment({
      role: session.user.role,
      userId: session.user.id,
      requestedById: attachment.request.requestedById,
      status: attachment.request.status,
      type: attachment.request.type,
    })
  ) {
    return actionFail("Unauthorized");
  }

  await prisma.requestAttachment.update({
    where: { id: attachment.id },
    data: {
      removedAt: new Date(),
      removedById: session.user.id,
    },
  });

  await recordRequestAuditEvent({
    requestId: attachment.requestId,
    userId: session.user.id,
    action: "attachment_removed",
    details: {
      attachmentId: attachment.id,
      originalName: attachment.originalName,
    },
  });

  revalidatePath(`/requests/${attachment.requestId}`);
  return actionOk(undefined);
}

export async function replaceUnitRequestAttachmentAction(
  formData: FormData
): Promise<ActionResult> {
  const session = await auth();
  if (!session?.user) return actionFail("Unauthorized");

  const requestId = String(formData.get("requestId") ?? "");
  const attachmentId = String(formData.get("attachmentId") ?? "");
  const file = formData.get("file");
  if (!requestId || !attachmentId) return actionFail("Invalid input");
  if (!(file instanceof File)) return actionFail("No file provided");

  const attachment = await prisma.requestAttachment.findFirst({
    where: { id: attachmentId, requestId, removedAt: null },
    include: { request: true },
  });
  if (!attachment) return actionFail("Attachment not found");

  if (
    !canManageRequestAttachment({
      role: session.user.role,
      userId: session.user.id,
      requestedById: attachment.request.requestedById,
      status: attachment.request.status,
      type: attachment.request.type,
    })
  ) {
    return actionFail("Unauthorized");
  }

  if (file.size === 0) return actionFail("File is empty");
  if (file.size > REQUEST_ATTACHMENT_MAX_BYTES) {
    return actionFail("File exceeds size limit");
  }
  if (!isAllowedRequestAttachmentMime(file.type)) {
    return actionFail("File type not allowed");
  }

  const storedName = buildRequestAttachmentStoredFilename(requestId, file.name);
  const bytes = Buffer.from(await file.arrayBuffer());
  await writeRequestAttachmentFile(storedName, bytes);

  const now = new Date();

  await prisma.$transaction(async (tx) => {
    await tx.requestAttachment.update({
      where: { id: attachment.id },
      data: {
        removedAt: now,
        removedById: session.user!.id,
      },
    });

    const created = await tx.requestAttachment.create({
      data: {
        requestId,
        storedName,
        originalName: file.name,
        mimeType: file.type,
        sizeBytes: file.size,
        uploadedById: session.user!.id,
      },
    });

    await tx.requestAuditEvent.create({
      data: {
        requestId,
        userId: session.user!.id,
        action: "attachment_replaced",
        details: {
          previousAttachmentId: attachment.id,
          previousName: attachment.originalName,
          newAttachmentId: created.id,
          newName: file.name,
        },
      },
    });
  });

  revalidatePath(`/requests/${requestId}`);
  return actionOk(undefined);
}

export async function getUnitRequestDetailAction(requestId: string) {
  const session = await auth();
  if (!session?.user) return null;

  const request = await loadRequestContext(requestId);
  if (!request) return null;

  const csScope =
    session.user.role === "CS_AGENT"
      ? await resolveCsAgentScope(session.user)
      : null;

  if (
    !canViewUnitRequest({
      role: session.user.role,
      userId: session.user.id,
      request,
      unitAgentId: request.unit?.agentId ?? null,
      csScope,
    })
  ) {
    return null;
  }

  return request;
}

export async function listUnitRequestsForUnit(unitId: string) {
  const session = await auth();
  if (!session?.user) return [];

  const csScope =
    session.user.role === "CS_AGENT"
      ? await resolveCsAgentScope(session.user)
      : null;

  const rows = await prisma.unitRequest.findMany({
    where: { unitId, deletedAt: null },
    orderBy: { updatedAt: "desc" },
    include: {
      requestedBy: { select: { id: true, name: true } },
      unit: { select: { agentId: true } },
    },
  });

  return rows.filter((request) =>
    canViewUnitRequest({
      role: session.user!.role,
      userId: session.user!.id,
      request,
      unitAgentId: request.unit?.agentId ?? null,
      csScope,
    })
  );
}
