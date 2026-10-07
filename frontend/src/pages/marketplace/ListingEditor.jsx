import { useEffect, useRef, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, Eye, Trash2, X } from 'lucide-react';

export const LISTING_CATEGORIES = [
  'Electronics',
  'Vehicles',
  'Real Estate',
  'Property',
  'Fashion',
  'Home & Garden',
];

export const CONDITIONS = ['New', 'Like New', 'Used', 'Refurbished'];

export const CITIES = ['Lahore', 'Karachi', 'Islamabad', 'Rawalpindi', 'Faisalabad', 'Multan', 'Abbottabad'];

const SPEC_FIELDS = {
  Electronics: ['Brand', 'Model', 'RAM', 'Storage', 'Processor', 'Warranty'],
  Vehicles: ['Make', 'Model', 'Year', 'Mileage', 'Fuel type', 'Transmission', 'Engine'],
  'Real Estate': ['Property type', 'Area', 'Bedrooms', 'Bathrooms', 'Furnishing'],
  Property: ['Property type', 'Area', 'Bedrooms', 'Bathrooms', 'Furnishing'],
  Fashion: ['Brand', 'Size', 'Color', 'Material'],
  'Home & Garden': ['Brand', 'Material', 'Dimensions'],
};

const EMPTY = {
  title: '',
  description: '',
  price: '',
  category: 'Electronics',
  subcategory: '',
  condition: 'Used',
  location: 'Lahore',
  quantity: '1',
  status: 'available',
};

function fieldClass() {
  return 'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900';
}

function ListingEditor({ initial, busy, error, onCancel, onSubmit }) {
  const [form, setForm] = useState(() => ({
    ...EMPTY,
    ...(initial
      ? {
          title: initial.title || '',
          description: initial.description || '',
          price: initial.price ?? '',
          category: initial.category || 'Electronics',
          subcategory: initial.subcategory || '',
          condition: initial.condition || 'Used',
          location: initial.location || 'Lahore',
          quantity: String(initial.quantity ?? 1),
          status: initial.status || 'available',
        }
      : {}),
  }));
  const [specs, setSpecs] = useState(() => ({ ...(initial?.specifications || {}) }));
  const [customKey, setCustomKey] = useState('');
  const [photos, setPhotos] = useState(() =>
    (initial?.images || []).map((url) => ({ kind: 'kept', url })),
  );
  const [localError, setLocalError] = useState('');
  const [preview, setPreview] = useState(false);
  const photosRef = useRef(photos);
  photosRef.current = photos;

  useEffect(() => {
    return () => {
      photosRef.current
        .filter((item) => item.kind === 'file')
        .forEach((item) => URL.revokeObjectURL(item.url));
    };
  }, []);

  const suggested = SPEC_FIELDS[form.category] || [];

  const setField = (key, value) => setForm((current) => ({ ...current, [key]: value }));

  const addFiles = (list) => {
    const next = [];
    for (const file of list) {
      const type = (file.type || '').toLowerCase();
      if (!['image/jpeg', 'image/png', 'image/gif'].includes(type)) {
        setLocalError('Use JPEG, PNG, or GIF images.');
        continue;
      }
      if (file.size > 5 * 1024 * 1024) {
        setLocalError('Each image must be 5 MB or smaller.');
        continue;
      }
      next.push({ kind: 'file', file, url: URL.createObjectURL(file) });
    }
    setPhotos((current) => [...current, ...next].slice(0, 6));
  };

  const move = (index, direction) => {
    setPhotos((current) => {
      const items = [...current];
      const target = index + direction;
      if (target < 0 || target >= items.length) return current;
      const [item] = items.splice(index, 1);
      items.splice(target, 0, item);
      return items;
    });
  };

  const removeAt = (index) => {
    setPhotos((current) => {
      const item = current[index];
      if (item?.kind === 'file') URL.revokeObjectURL(item.url);
      return current.filter((_, itemIndex) => itemIndex !== index);
    });
  };

  const submit = (event) => {
    event.preventDefault();
    setLocalError('');
    if (photos.length === 0 && form.status !== 'draft') {
      setLocalError('Add at least one product image before publishing.');
      return;
    }
    const specifications = {};
    Object.entries(specs).forEach(([key, value]) => {
      if (key.trim() && String(value).trim()) specifications[key.trim()] = String(value).trim();
    });
    onSubmit({
      listing: {
        ...(initial?.externalId ? { id: initial.externalId } : {}),
        ...form,
        specifications,
      },
      images: photos.filter((item) => item.kind === 'file').map((item) => item.file),
      imagePlan: photos.map((item) => (item.kind === 'kept' ? item.url : 'new')),
    });
  };

  return (
    <form onSubmit={submit} className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-lg font-semibold text-slate-900">
          {initial ? 'Edit listing' : 'Create listing'}
        </h2>
        <button type="button" className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1.5 text-sm font-medium text-slate-700 transition hover:bg-slate-100" onClick={onCancel}>
          <X className="h-4 w-4" />
          Close
        </button>
      </div>
      {localError || error ? (
        <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{localError || error}</p>
      ) : null}
      <input className={fieldClass()} placeholder="Product title" value={form.title} onChange={(e) => setField('title', e.target.value)} required />
      <textarea className={fieldClass()} rows={4} placeholder="Detailed description" value={form.description} onChange={(e) => setField('description', e.target.value)} required />
      <div className="grid gap-2 sm:grid-cols-2">
        <input className={fieldClass()} type="number" min="1" placeholder="Price in PKR" value={form.price} onChange={(e) => setField('price', e.target.value)} required />
        <label className="block text-sm font-medium text-slate-800">
          Quantity
          <input className={`${fieldClass()} mt-1`} type="number" min="1" max="999" value={form.quantity} onChange={(e) => setField('quantity', e.target.value)} required />
        </label>
        <select className={fieldClass()} value={form.category} onChange={(e) => setField('category', e.target.value)}>
          {LISTING_CATEGORIES.map((category) => (
            <option key={category}>{category}</option>
          ))}
        </select>
        <input className={fieldClass()} placeholder="Subcategory (optional)" value={form.subcategory} onChange={(e) => setField('subcategory', e.target.value)} />
        <select className={fieldClass()} value={form.condition} onChange={(e) => setField('condition', e.target.value)}>
          {CONDITIONS.map((condition) => (
            <option key={condition}>{condition}</option>
          ))}
        </select>
        <input className={fieldClass()} list="listing-cities" placeholder="City" value={form.location} onChange={(e) => setField('location', e.target.value)} required />
        <datalist id="listing-cities">
          {CITIES.map((city) => (
            <option key={city} value={city} />
          ))}
        </datalist>
        <select className={fieldClass()} value={form.status} onChange={(e) => setField('status', e.target.value)}>
          <option value="available">Publish as available</option>
          <option value="draft">Save as draft</option>
          <option value="sold">Mark as sold</option>
        </select>
      </div>
      <div className="space-y-2">
        <p className="text-sm font-medium text-slate-800">Specifications</p>
        {suggested.map((name) => (
          <label key={name} className="grid gap-1 text-xs text-slate-500 sm:grid-cols-[140px_1fr] sm:items-center">
            {name}
            <input className={fieldClass()} value={specs[name] || ''} onChange={(e) => setSpecs((current) => ({ ...current, [name]: e.target.value }))} />
          </label>
        ))}
        {Object.keys(specs)
          .filter((key) => !suggested.includes(key))
          .map((key) => (
            <label key={key} className="grid gap-1 text-xs text-slate-500 sm:grid-cols-[140px_1fr] sm:items-center">
              {key}
              <input className={fieldClass()} value={specs[key] || ''} onChange={(e) => setSpecs((current) => ({ ...current, [key]: e.target.value }))} />
            </label>
          ))}
        <div className="flex gap-2">
          <input className={fieldClass()} placeholder="Custom detail name" value={customKey} onChange={(e) => setCustomKey(e.target.value)} />
          <button
            type="button"
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            onClick={() => {
              const name = customKey.trim();
              if (!name) return;
              setSpecs((current) => ({ ...current, [name]: current[name] || '' }));
              setCustomKey('');
            }}
          >
            Add
          </button>
        </div>
      </div>
      <div>
        <label className="block text-sm font-medium text-slate-800">
          Product images
          <input
            type="file"
            accept="image/jpeg,image/png,image/gif"
            multiple
            className="mt-1 block w-full text-sm"
            onChange={(e) => {
              addFiles(Array.from(e.target.files || []));
              e.target.value = '';
            }}
          />
        </label>
        <div className="mt-2 grid grid-cols-3 gap-2">
          {photos.map((item, index) => (
            <div key={item.url} className="space-y-1">
              <img src={item.url} alt="" className="h-24 w-full rounded-lg object-cover" />
              <div className="flex gap-1">
                <button type="button" className="inline-flex items-center gap-0.5 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700" onClick={() => move(index, -1)}>
                  <ChevronLeft className="h-3.5 w-3.5" />
                  Left
                </button>
                <button type="button" className="inline-flex items-center gap-0.5 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700" onClick={() => move(index, 1)}>
                  Right
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
                <button type="button" className="inline-flex items-center gap-0.5 rounded-full bg-rose-50 px-2.5 py-1 text-xs font-medium text-rose-600" onClick={() => removeAt(index)}>
                  <Trash2 className="h-3.5 w-3.5" />
                  Remove
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
      {preview ? (
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm">
          <p className="font-semibold text-slate-900">{form.title || 'Untitled'}</p>
          <p className="text-base font-semibold">PKR {Number(form.price || 0).toLocaleString()}</p>
          <p className="text-slate-600">{form.category}{form.subcategory ? ` · ${form.subcategory}` : ''} · {form.condition} · {form.location} · Qty {form.quantity || 1}</p>
          <p className="mt-1 text-slate-700">{form.description}</p>
        </div>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <button type="button" className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-100" onClick={() => setPreview((value) => !value)}>
          <Eye className="h-4 w-4" />
          {preview ? 'Hide preview' : 'Preview'}
        </button>
        <button type="submit" disabled={busy} className="inline-flex items-center gap-1.5 rounded-full bg-slate-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-50">
          <Check className="h-4 w-4" />
          {busy ? 'Saving…' : initial ? 'Save changes' : 'Publish listing'}
        </button>
      </div>
    </form>
  );
}

export default ListingEditor;
