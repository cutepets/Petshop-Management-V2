# Pet Vaccination Book Photos Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add editable vaccination shots and move vaccination photos to a shared pet-level book image set.

**Architecture:** Extend the pet aggregate to expose shared vaccination book image URLs, add a shot update command plus a pet-level image replacement endpoint, then update the pet profile UI to manage shared images and edit shots with one modal. Existing per-shot image data remains stored but unused.

**Tech Stack:** Next.js, React Query, NestJS CQRS, Prisma, Jest

---

### Task 1: Extend pet data model and API contracts

**Files:**
- Modify: `packages/database/prisma/schema.prisma`
- Modify: `packages/shared/src/types/pet.types.ts`
- Modify: `packages/api-client/src/dto/pet.dto.ts`
- Modify: `apps/web/src/lib/api/pet.api.ts`

- [ ] **Step 1: Write the failing type/API tests**

Add contract coverage where available for vaccination payloads and pet profile response shape.

- [ ] **Step 2: Run targeted tests to verify failure**

Run: `npm test -- pet`
Expected: FAIL on missing shared photo field or update payload coverage.

- [ ] **Step 3: Add the minimal contract changes**

- Add pet-level vaccination book photo field.
- Remove per-shot photo input from active add payloads.
- Add update-shot and replace-book-photo client calls.

- [ ] **Step 4: Re-run targeted tests**

Run: `npm test -- pet`
Expected: PASS for contract-level assertions.

### Task 2: Add backend support for shot editing and shared image replacement

**Files:**
- Modify: `apps/api/src/modules/pet/pet.controller.ts`
- Modify: `apps/api/src/modules/pet/application/ports/pet-medical-records.port.ts`
- Modify: `apps/api/src/modules/pet/infrastructure/adapters/prisma-pet-medical-records.ts`
- Create or modify pet command/dto files for vaccination update and book image replacement
- Modify: `apps/api/src/modules/pet/pet.controller.spec.ts`
- Modify: `apps/api/src/modules/pet/pet-handlers.spec.ts`

- [ ] **Step 1: Write failing controller/handler tests**

Cover:
- updating a vaccination record
- replacing shared vaccination book images
- rejecting uploads beyond 3 images

- [ ] **Step 2: Run the focused backend tests to verify failure**

Run: `npm test -- apps/api/src/modules/pet/pet.controller.spec.ts apps/api/src/modules/pet/pet-handlers.spec.ts`
Expected: FAIL because update endpoint and shared book image behavior do not exist yet.

- [ ] **Step 3: Implement the minimal backend changes**

- Add update vaccination command/handler/repository method.
- Add pet-level shared image persistence and overwrite behavior.
- Keep image validation consistent with existing upload rules.

- [ ] **Step 4: Re-run the focused backend tests**

Run: `npm test -- apps/api/src/modules/pet/pet.controller.spec.ts apps/api/src/modules/pet/pet-handlers.spec.ts`
Expected: PASS

### Task 3: Update pet profile UI for add/edit shots and shared book images

**Files:**
- Modify: `apps/web/src/components/pet/QuickVaccinationModal.tsx`
- Modify: `apps/web/src/components/pet/UnifiedPetProfile.tsx`
- Add tests if the web app already has coverage around these components

- [ ] **Step 1: Write failing UI tests or add minimal regression coverage**

Cover:
- edit button per vaccination row
- modal switching between add/edit modes
- shared book image replace flow

- [ ] **Step 2: Run the targeted web tests to verify failure**

Run: `npm test -- QuickVaccinationModal UnifiedPetProfile`
Expected: FAIL because edit flow and shared image UI are missing.

- [ ] **Step 3: Implement the minimal UI changes**

- Remove per-shot image upload from the modal.
- Add edit mode support.
- Add shared image section with replace behavior and 1-3 image cap.

- [ ] **Step 4: Re-run the targeted web tests**

Run: `npm test -- QuickVaccinationModal UnifiedPetProfile`
Expected: PASS

### Task 4: Verify integrated behavior end-to-end

**Files:**
- Modify only as needed based on verification findings

- [ ] **Step 1: Run focused backend and web test suites together**

Run: `npm test -- apps/api/src/modules/pet/pet.controller.spec.ts apps/api/src/modules/pet/pet-handlers.spec.ts QuickVaccinationModal UnifiedPetProfile`
Expected: PASS

- [ ] **Step 2: Run any repo-specific lint/typecheck command that covers touched code**

Run: inspect package scripts, then execute the minimal relevant validation command.
Expected: PASS

- [ ] **Step 3: Review changed scope before completion**

Run: `git diff --stat` and `git diff -- apps/api/src/modules/pet apps/web/src/components/pet packages/shared/src/types packages/api-client/src/dto packages/database/prisma/schema.prisma`
Expected: only vaccination-related files and intended contract changes.
