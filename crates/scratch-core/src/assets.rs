//! Asset storage: images live in `<data-dir>/assets/` and are referenced from note
//! content as `assets/<name>`.

use std::path::{Path, PathBuf};

use anyhow::{bail, Context, Result};
use uuid::Uuid;

use crate::db::Store;

/// Image extensions accepted for pasted/uploaded assets (same list as the
/// desktop `copy_image_to_assets` command).
const ALLOWED_IMAGE_EXTENSIONS: &[&str] = &[
    "jpg", "jpeg", "png", "gif", "webp", "svg", "bmp", "tiff", "tif", "ico", "avif",
];

fn normalize_image_extension(ext: &str) -> Result<String> {
    let trimmed = ext.trim().trim_start_matches('.').to_ascii_lowercase();
    if trimmed.is_empty()
        || trimmed.len() > 5
        || !trimmed.chars().all(|c| c.is_ascii_alphanumeric())
    {
        bail!("Invalid image extension: {ext}");
    }
    if !ALLOWED_IMAGE_EXTENSIONS.contains(&trimmed.as_str()) {
        bail!("Unsupported image extension: {ext}");
    }
    Ok(trimmed)
}

impl Store {
    /// Persist image bytes as `assets/<uuid>.<ext>` and return that relative path.
    pub fn save_image_bytes(&self, bytes: &[u8], ext: &str) -> Result<String> {
        if bytes.is_empty() {
            bail!("Cannot save an empty image");
        }
        let ext = normalize_image_extension(ext)?;

        let assets_dir = self.assets_dir();
        std::fs::create_dir_all(&assets_dir).with_context(|| {
            format!("failed to create assets directory {}", assets_dir.display())
        })?;

        let file_name = format!("{}.{}", Uuid::new_v4(), ext);
        let path = assets_dir.join(&file_name);
        std::fs::write(&path, bytes)
            .with_context(|| format!("failed to write asset {}", path.display()))?;
        Ok(format!("assets/{file_name}"))
    }

    /// Resolve an asset name (`uuid.png`, or `assets/uuid.png`) to an absolute
    /// path inside the assets directory.
    ///
    /// Path traversal is rejected: the name must be a single normal path
    /// component and the resolved path must stay inside the assets directory.
    pub fn asset_path(&self, name: &str) -> Result<PathBuf> {
        let trimmed = name.trim();
        if trimmed.is_empty() {
            bail!("Asset name must not be empty");
        }
        if trimmed.contains('\0') {
            bail!("Asset name must not contain NUL bytes");
        }

        let relative = trimmed.strip_prefix("assets/").unwrap_or(trimmed);
        let components: Vec<std::path::Component<'_>> = Path::new(relative).components().collect();
        if components.len() != 1 {
            bail!("Invalid asset name: {name}");
        }
        match components.first() {
            Some(std::path::Component::Normal(_)) => {}
            _ => bail!("Invalid asset name: {name}"),
        }

        let assets_dir = self.assets_dir();
        let resolved = assets_dir.join(relative);
        if !resolved.starts_with(&assets_dir) {
            bail!("Invalid asset name: {name}");
        }
        Ok(resolved)
    }
}
