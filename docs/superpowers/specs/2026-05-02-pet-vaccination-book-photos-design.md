# Pet Vaccination Book Photos Design

**Goal:** Move vaccination images from per-shot records to a shared pet-level vaccination book, while adding shot edit support in the pet profile.

## Scope

- Add edit support for individual vaccination rows in the pet profile.
- Remove per-vaccination image storage from the active add/edit flow.
- Store 1-3 shared vaccination book images at the pet level.
- Replacing book images overwrites the previous shared images.

## Data Model

- Keep `PetVaccination` for shot records: `vaccineName`, `date`, `nextDueDate`, `notes`.
- Stop using `PetVaccination.photoUrl` in new UI/API behavior.
- Add a pet-level field to store shared book images as a JSON string array of URLs, capped at 3 entries.
- Existing per-shot `photoUrl` data is left in place but no longer used by the UI.

## API Changes

- Keep `POST /pets/:id/vaccinations` for creating a shot without image upload.
- Add `PUT /pets/:id/vaccinations/:vaccinationId` for editing an existing shot.
- Add a pet-level endpoint to replace shared vaccination book images with 1-3 uploaded files.
- Keep upload validation aligned with existing pet image upload rules.

## Web UI Changes

- Add a shared “Ảnh sổ tiêm” section in the vaccination tab.
- Allow selecting and replacing 1-3 shared images for the pet.
- Add a `Sửa` action on each vaccination row.
- Reuse one modal for add/edit shot flows, with image fields removed.

## Compatibility

- Existing vaccination entries remain valid.
- Existing per-shot image URLs are ignored by the new UI.
- Overwrite behavior is intentional: the latest shared upload becomes the full source of truth.

## Testing

- API: create shot, update shot, replace shared book images, reject more than 3 images.
- Web: vaccination list shows edit action, add/edit modal saves correctly, shared images replace old images in the profile.
