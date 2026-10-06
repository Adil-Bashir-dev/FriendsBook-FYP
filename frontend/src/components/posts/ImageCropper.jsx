import { useEffect, useRef, useState } from 'react';

const OUTPUT_WIDTH = 1200;
const OUTPUT_HEIGHT = 900;

function clampPan(value) {
  return Math.min(1, Math.max(-1, value));
}

function coverPlacement(imageWidth, imageHeight, frameWidth, frameHeight, zoom, panX, panY) {
  const scale = Math.max(frameWidth / imageWidth, frameHeight / imageHeight) * zoom;
  const drawWidth = imageWidth * scale;
  const drawHeight = imageHeight * scale;
  const maxX = (drawWidth - frameWidth) / 2;
  const maxY = (drawHeight - frameHeight) / 2;
  return {
    drawWidth,
    drawHeight,
    left: (frameWidth - drawWidth) / 2 + clampPan(panX) * maxX,
    top: (frameHeight - drawHeight) / 2 + clampPan(panY) * maxY,
    maxX,
    maxY,
  };
}

export function cropImageFile(file, { zoom = 1, panX = 0, panY = 0 } = {}) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = OUTPUT_WIDTH;
      canvas.height = OUTPUT_HEIGHT;
      const context = canvas.getContext('2d');
      if (!context) {
        URL.revokeObjectURL(url);
        reject(new Error('Could not crop image'));
        return;
      }
      const place = coverPlacement(
        image.width,
        image.height,
        OUTPUT_WIDTH,
        OUTPUT_HEIGHT,
        zoom,
        panX,
        panY,
      );
      context.drawImage(image, place.left, place.top, place.drawWidth, place.drawHeight);
      canvas.toBlob(
        (blob) => {
          URL.revokeObjectURL(url);
          if (!blob) {
            reject(new Error('Could not crop image'));
            return;
          }
          const name = file.name.replace(/\.[^.]+$/, '') || 'photo';
          resolve(
            new File([blob], `${name}.jpg`, {
              type: 'image/jpeg',
              lastModified: Date.now(),
            }),
          );
        },
        'image/jpeg',
        0.92,
      );
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Could not read image'));
    };
    image.src = url;
  });
}

function ImageCropper({ file, zoom, panX, panY, onChange }) {
  const frameRef = useRef(null);
  const dragRef = useRef(null);
  const [frame, setFrame] = useState({ width: 0, height: 0 });
  const [previewUrl, setPreviewUrl] = useState('');
  const [imageSize, setImageSize] = useState(null);

  useEffect(() => {
    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
    const image = new Image();
    image.onload = () => setImageSize({ width: image.width, height: image.height });
    image.src = url;
    return () => URL.revokeObjectURL(url);
  }, [file]);

  useEffect(() => {
    const node = frameRef.current;
    if (!node) return undefined;
    const measure = () => setFrame({ width: node.clientWidth, height: node.clientHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const place =
    imageSize && frame.width
      ? coverPlacement(imageSize.width, imageSize.height, frame.width, frame.height, zoom, panX, panY)
      : null;

  const onPointerDown = (event) => {
    if (!place) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = {
      x: event.clientX,
      y: event.clientY,
      panX,
      panY,
      maxX: place.maxX,
      maxY: place.maxY,
    };
  };

  const onPointerMove = (event) => {
    const drag = dragRef.current;
    if (!drag) return;
    const nextX = drag.maxX ? drag.panX + (event.clientX - drag.x) / drag.maxX : drag.panX;
    const nextY = drag.maxY ? drag.panY + (event.clientY - drag.y) / drag.maxY : drag.panY;
    onChange({
      zoom,
      panX: clampPan(nextX),
      panY: clampPan(nextY),
    });
  };

  const endDrag = () => {
    dragRef.current = null;
  };

  return (
    <div className="space-y-2">
      <div
        ref={frameRef}
        className="crop-stage relative h-56 w-full cursor-grab overflow-hidden rounded-lg bg-slate-900 active:cursor-grabbing"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
      >
        {previewUrl && place ? (
          <img
            src={previewUrl}
            alt=""
            draggable={false}
            className="absolute max-w-none select-none"
            style={{
              width: place.drawWidth,
              height: place.drawHeight,
              left: place.left,
              top: place.top,
            }}
          />
        ) : null}
      </div>
      <label className="flex items-center gap-2 text-xs text-slate-500">
        Zoom
        <input
          type="range"
          min="1"
          max="3"
          step="0.01"
          value={zoom}
          onChange={(event) =>
            onChange({ zoom: Number(event.target.value), panX, panY })
          }
        />
      </label>
      <p className="text-xs text-slate-500">
        Drag the photo so the important part stays in frame.
      </p>
    </div>
  );
}

export default ImageCropper;
