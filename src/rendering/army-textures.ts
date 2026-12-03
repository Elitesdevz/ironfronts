
const ARMY_MARKER_PLATE_URL = new URL('../ui/assets/skins/army-counter-cartouche.png', import.meta.url).href;
const ARMY_ROSTER_PLATE_URL = new URL('../ui/assets/skins/army-roster-plaque.png', import.meta.url).href;
const ARMY_UNIT_SILHOUETTES_URL = new URL('../ui/assets/army-unit-silhouettes.png', import.meta.url).href;

export async function loadArmyMarkerPlateTexture(device: GPUDevice): Promise<GPUTexture> {
  try {
    const response = await fetch(ARMY_MARKER_PLATE_URL);
    if (!response.ok) throw new Error(`Marker plate request failed: ${response.status}`);
    const bitmap = await createImageBitmap(await response.blob());
    const texture = device.createTexture({
      label: 'painted army marker plate',
      size: [bitmap.width, bitmap.height],
      format: 'rgba8unorm-srgb',
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT,
    });
    device.queue.copyExternalImageToTexture(
      { source: bitmap }, { texture }, [bitmap.width, bitmap.height],
    );
    bitmap.close();
    return texture;
  } catch (error) {
    // Keep the strategic layer usable if the optional painted surface cannot
    // load. The shader still supplies its border, unit glyph, count and bar.
    console.warn('Could not load the painted army marker plate; using a flat fallback.', error);
    const texture = device.createTexture({
      label: 'flat army marker fallback',
      size: [1, 1],
      format: 'rgba8unorm-srgb',
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
    });
    device.queue.writeTexture(
      { texture }, new Uint8Array([48, 58, 48, 255]),
      { bytesPerRow: 4, rowsPerImage: 1 }, [1, 1],
    );
    return texture;
  }
}

export async function loadArmyUnitSilhouettesTexture(device: GPUDevice): Promise<GPUTexture> {
  try {
    const response = await fetch(ARMY_UNIT_SILHOUETTES_URL);
    if (!response.ok) throw new Error(`Army silhouette request failed: ${response.status}`);
    const bitmap = await createImageBitmap(await response.blob());
    const texture = device.createTexture({
      label: 'army marker unit silhouette atlas',
      size: [bitmap.width, bitmap.height],
      format: 'rgba8unorm-srgb',
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT,
    });
    device.queue.copyExternalImageToTexture(
      { source: bitmap }, { texture }, [bitmap.width, bitmap.height],
    );
    bitmap.close();
    return texture;
  } catch (error) {
    console.warn('Could not load army silhouettes; using an opaque fallback.', error);
    const texture = device.createTexture({
      label: 'army silhouette fallback',
      size: [1, 1],
      format: 'rgba8unorm-srgb',
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
    });
    device.queue.writeTexture(
      { texture }, new Uint8Array([246, 241, 218, 255]),
      { bytesPerRow: 4, rowsPerImage: 1 }, [1, 1],
    );
    return texture;
  }
}

export async function loadArmyRosterPlateTexture(device: GPUDevice): Promise<GPUTexture> {
  try {
    const response = await fetch(ARMY_ROSTER_PLATE_URL);
    if (!response.ok) throw new Error(`Army roster plate request failed: ${response.status}`);
    const bitmap = await createImageBitmap(await response.blob());
    const texture = device.createTexture({
      label: 'painted army roster plaque',
      size: [bitmap.width, bitmap.height],
      format: 'rgba8unorm-srgb',
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT,
    });
    device.queue.copyExternalImageToTexture(
      { source: bitmap }, { texture }, [bitmap.width, bitmap.height],
    );
    bitmap.close();
    return texture;
  } catch (error) {
    console.warn('Could not load the painted army roster plaque; using a flat fallback.', error);
    const texture = device.createTexture({
      label: 'flat army roster fallback',
      size: [1, 1],
      format: 'rgba8unorm-srgb',
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
    });
    device.queue.writeTexture(
      { texture }, new Uint8Array([38, 45, 36, 255]),
      { bytesPerRow: 4, rowsPerImage: 1 }, [1, 1],
    );
    return texture;
  }
}
