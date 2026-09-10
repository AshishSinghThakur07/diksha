# File & Document Strategy

> **Note:** NOT fully implemented in Module 00.

## Storage Backend
- **Provider:** Supabase Storage.

## Bucket Structure
- Shared bucket with path-based isolation: `/{institute_id}/{branch_id}/...`
- (Alternative: One bucket per institute, depending on scale constraints).

## File Naming
- Use UUID-based naming internally to avoid conflicts.
- Original filename is stored in metadata or the database.

## Access Control
- **RLS on Storage:** Row Level Security policies applied to storage buckets.
- **Private Files:** Serve via Signed URLs.
- **Public Files:** Public URLs only for truly public assets (e.g., Institute logo).

## Allowed File Types
- Documents: `PDF`, `DOCX`, `DOC`, `XLSX`, `XLS`, `PPTX`, `PPT`
- Images: `JPG`, `JPEG`, `PNG`, `GIF`
- Media: `MP4`, `MP3`
- Archives: `ZIP`

## File Size Limits
- Default: 10MB per file.
- Configurable based on the institute's subscription plan.

## Upload Flow
1. Client selects file.
2. Server validates mime type and size.
3. Upload to Supabase Storage.
4. Record file metadata in the database.

## Download Flow
1. Server checks authorization.
2. Server generates a signed URL.
3. Client downloads via the URL.

## Future Enhancements
- Virus scanning on upload.
- Image optimization (resize/compress) on upload.

## Metadata Management
Store in DB: `original_name`, `mime_type`, `size_bytes`, `uploaded_by`, `institute_id`, `category`.
**Categories:** `study_material`, `assignment`, `submission`, `profile_photo`, `document`.

## Cleanup
- Implement jobs for orphaned file detection and storage quota enforcement.
