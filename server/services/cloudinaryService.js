import { v2 as cloudinary } from 'cloudinary';

// Configure Cloudinary with environment variables
cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET,
    secure: true
});

/**
 * Extracts public_id and resource_type from a Cloudinary URL.
 * Handles paths with folders and transformations.
 * 
 * @param {string} url - Full Cloudinary URL
 * @returns {{ publicId: string, resourceType: string } | null}
 */
export function parseCloudinaryUrl(url) {
    if (!url || typeof url !== 'string' || !url.includes('cloudinary.com')) {
        return null;
    }

    try {
        const parsed = new URL(url);
        const parts = parsed.pathname.split('/');
        
        // Find upload index
        const uploadIdx = parts.indexOf('upload');
        if (uploadIdx === -1) return null;

        // Resource type is preceding 'upload' (e.g., /image/upload, /raw/upload, /video/upload)
        const resourceType = uploadIdx > 0 ? parts[uploadIdx - 1] : 'image';

        // Segments after upload (ignoring transformations and version string like v12345)
        let publicSegments = parts.slice(uploadIdx + 1);
        if (publicSegments[0] && /^v\d+$/.test(publicSegments[0])) {
            publicSegments = publicSegments.slice(1);
        } else if (publicSegments[1] && /^v\d+$/.test(publicSegments[1])) {
            // In case there was a transformation before the version segment
            publicSegments = publicSegments.slice(2);
        }

        if (publicSegments.length === 0) return null;

        let publicIdWithExt = publicSegments.join('/');
        
        // For images and videos, Cloudinary public_id omits the file extension
        // For raw files (PDFs, docs), extension is part of public_id
        if (resourceType === 'raw') {
            return { publicId: publicIdWithExt, resourceType };
        }

        const lastDot = publicIdWithExt.lastIndexOf('.');
        const publicId = lastDot !== -1 ? publicIdWithExt.substring(0, lastDot) : publicIdWithExt;

        return { publicId, resourceType };
    } catch (err) {
        console.error('[Cloudinary] Error parsing URL:', url, err);
        return null;
    }
}

/**
 * Delete a single asset from Cloudinary.
 * @param {string} publicId
 * @param {string} resourceType - 'image' | 'raw' | 'video'
 */
export async function deleteAsset(publicId, resourceType = 'image') {
    if (!publicId) return;
    try {
        const result = await cloudinary.uploader.destroy(publicId, { resource_type: resourceType });
        console.log(`[Cloudinary] Deleted asset (${resourceType}): ${publicId} ->`, result);
        return result;
    } catch (err) {
        console.error(`[Cloudinary] Failed to delete asset ${publicId}:`, err);
    }
}

/**
 * Cascade purge all Cloudinary media attached to a post/event.
 * @param {object} post - The post/event document being deleted
 */
export async function deletePostAssets(post) {
    if (!post) return;

    const urlsToDelete = [];

    // 1. Cover / main images
    if (post.coverImage) urlsToDelete.push({ url: post.coverImage, type: 'image' });
    if (post.image && post.image !== post.coverImage) urlsToDelete.push({ url: post.image, type: 'image' });

    // 2. Budget receipts
    if (post.budgetUrl) urlsToDelete.push({ url: post.budgetUrl, type: 'auto' });
    if (post.budgetImage && post.budgetImage !== post.budgetUrl) urlsToDelete.push({ url: post.budgetImage, type: 'auto' });

    // 3. Report files
    if (post.reportUrl) urlsToDelete.push({ url: post.reportUrl, type: 'raw' });

    // 4. Certificate template
    if (post.certificateTemplateUrl) urlsToDelete.push({ url: post.certificateTemplateUrl, type: 'image' });
    if (post.certificateTemplate?.templateUrl) urlsToDelete.push({ url: post.certificateTemplate.templateUrl, type: 'image' });

    // 5. Image galleries (descriptionImages, eventPhotos)
    if (Array.isArray(post.descriptionImages)) {
        post.descriptionImages.forEach(u => u && urlsToDelete.push({ url: u, type: 'image' }));
    }
    if (Array.isArray(post.eventPhotos)) {
        post.eventPhotos.forEach(u => u && urlsToDelete.push({ url: u, type: 'image' }));
    }

    // 6. Attachments
    if (Array.isArray(post.attachments)) {
        for (const att of post.attachments) {
            if (att.publicId) {
                const resType = att.type === 'video' ? 'video' : (att.type === 'pdf' ? 'raw' : 'image');
                deleteAsset(att.publicId, resType).catch(() => {});
            } else if (att.url) {
                urlsToDelete.push({ url: att.url, type: att.type || 'auto' });
            }
        }
    }

    // Process all URLs
    for (const item of urlsToDelete) {
        const parsed = parseCloudinaryUrl(item.url);
        if (parsed) {
            const resType = item.type !== 'auto' ? item.type : parsed.resourceType;
            deleteAsset(parsed.publicId, resType).catch(err => {
                console.warn(`[Cloudinary] Error deleting ${parsed.publicId}:`, err.message);
            });
        }
    }
}

/**
 * Compares old post with new updates and purges removed media from Cloudinary.
 * @param {object} oldPost 
 * @param {object} updates 
 */
export async function purgeRemovedPostMedia(oldPost, updates) {
    if (!oldPost || !updates) return;

    // Cover image changed / removed
    if (updates.coverImage !== undefined && oldPost.coverImage && updates.coverImage !== oldPost.coverImage) {
        const parsed = parseCloudinaryUrl(oldPost.coverImage);
        if (parsed) deleteAsset(parsed.publicId, 'image').catch(() => {});
    }

    // Budget changed
    if (updates.budgetUrl !== undefined && oldPost.budgetUrl && updates.budgetUrl !== oldPost.budgetUrl) {
        const parsed = parseCloudinaryUrl(oldPost.budgetUrl);
        if (parsed) deleteAsset(parsed.publicId, parsed.resourceType).catch(() => {});
    }

    // Report changed
    if (updates.reportUrl !== undefined && oldPost.reportUrl && updates.reportUrl !== oldPost.reportUrl) {
        const parsed = parseCloudinaryUrl(oldPost.reportUrl);
        if (parsed) deleteAsset(parsed.publicId, 'raw').catch(() => {});
    }

    // Diff description images
    if (Array.isArray(updates.descriptionImages) && Array.isArray(oldPost.descriptionImages)) {
        const newSet = new Set(updates.descriptionImages);
        oldPost.descriptionImages.forEach(oldUrl => {
            if (oldUrl && !newSet.has(oldUrl)) {
                const parsed = parseCloudinaryUrl(oldUrl);
                if (parsed) deleteAsset(parsed.publicId, 'image').catch(() => {});
            }
        });
    }

    // Diff event photos
    if (Array.isArray(updates.eventPhotos) && Array.isArray(oldPost.eventPhotos)) {
        const newSet = new Set(updates.eventPhotos);
        oldPost.eventPhotos.forEach(oldUrl => {
            if (oldUrl && !newSet.has(oldUrl)) {
                const parsed = parseCloudinaryUrl(oldUrl);
                if (parsed) deleteAsset(parsed.publicId, 'image').catch(() => {});
            }
        });
    }

    // Diff attachments
    if (Array.isArray(updates.attachments) && Array.isArray(oldPost.attachments)) {
        const newUrls = new Set(updates.attachments.map(a => a.url).filter(Boolean));
        const newPids = new Set(updates.attachments.map(a => a.publicId).filter(Boolean));

        oldPost.attachments.forEach(oldAtt => {
            if (oldAtt.publicId && !newPids.has(oldAtt.publicId)) {
                const resType = oldAtt.type === 'video' ? 'video' : (oldAtt.type === 'pdf' ? 'raw' : 'image');
                deleteAsset(oldAtt.publicId, resType).catch(() => {});
            } else if (oldAtt.url && !newUrls.has(oldAtt.url)) {
                const parsed = parseCloudinaryUrl(oldAtt.url);
                if (parsed) deleteAsset(parsed.publicId, parsed.resourceType).catch(() => {});
            }
        });
    }
}

export default cloudinary;

