import { FolderIcon } from './gallery/LibraryIcons';
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { ArrowLeftIcon, ArrowTopRightIcon, CheckIcon, CheckCircledIcon, ChevronLeftIcon, ChevronRightIcon, Cross2Icon, ImageIcon, MagnifyingGlassIcon, MixerHorizontalIcon, PlusIcon, ReloadIcon, StarFilledIcon, StarIcon, TrashIcon } from '@radix-ui/react-icons';
import { useData } from '../../context/DataContext';
import { useApprovals } from '../../hooks/useApprovals';
import { ImageUpload } from '../ImageUpload';
import type { GalleryImage, GallerySettings } from '../../types/data';
import { availableEventCategories } from '../../utils/eventPresentation';
import { resolveGalleryProfiles } from '../../utils/galleryCategories';
import { driveFileId, galleryImageUrl } from '../../../shared/galleryMedia';
import { photoAlbums, photoDraft, photoSource, validatePhoto, type PhotoDraft } from './gallery/library';
import { GalleryPhoto } from './gallery/GalleryPhoto';
import { GalleryDrawer } from './gallery/GalleryDrawer';
import { GoogleDriveImporter } from './GoogleDriveImporter';
import '../../styles/GalleryLibrary.css';
const pageSize = 40;
const EMPTY_IMAGES: GalleryImage[] = [];
const EMPTY_EVENT_CATEGORIES: never[] = [];
const messageOf = (error: unknown) => error instanceof Error ? error.message : 'This change could not be saved. Please retry.';
export const GalleryManagement = () => {
  const { galleryImages = EMPTY_IMAGES, eventCategories = EMPTY_EVENT_CATEGORIES, galleryLoading, galleryError, homepageSettings, gallerySettings, loadGalleryImages, addGalleryImage, updateGalleryImage, bulkUpdateGalleryImages, deleteGalleryImage, bulkDeleteGalleryImages, updateGallerySettings } = useData();
  const { checkRequiresApproval, submitForApproval } = useApprovals({ listen: false });
  const [view, setView] = useState<'albums' | 'photos'>('albums');
  const [album, setAlbum] = useState('');
  const [query, setQuery] = useState(''), [category, setCategory] = useState('all'), [year, setYear] = useState('all'), [state, setState] = useState('all'), [sort, setSort] = useState('newest');
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [selecting, setSelecting] = useState(false);
  const [bulkCategory, setBulkCategory] = useState('');
  const [failed, setFailed] = useState<Set<number>>(new Set());
  const [retryKey, setRetryKey] = useState(0);
  const [editor, setEditor] = useState<{ id?: number; draft: PhotoDraft } | null>(null);
  const [busy, setBusy] = useState(false), [uploading, setUploading] = useState(false), [importBusy, setImportBusy] = useState(false);
  const [formError, setFormError] = useState('');
  const [feedback, setFeedback] = useState<{ text: string; error?: boolean } | null>(null);
  const [panel, setPanel] = useState<'drive' | 'health' | 'settings' | null>(null);
  const [deleting, setDeleting] = useState<number[] | null>(null);
  const [settings, setSettings] = useState<Partial<GallerySettings>>({});
  const configuredProfiles = useMemo(
    () => resolveGalleryProfiles(gallerySettings, galleryImages, { includeDisabled: true, eventCategories }),
    [gallerySettings, galleryImages, eventCategories]
  );
  const lock = useRef(false);
  useEffect(() => { void loadGalleryImages(); }, [loadGalleryImages]);
  const albums = useMemo(() => photoAlbums(galleryImages), [galleryImages]);
  const activeAlbum = albums.find(item => item.key === album);
  const categories = useMemo(
    () => [...new Set([
      ...availableEventCategories(eventCategories, galleryImages),
      ...configuredProfiles.map(item => item.id),
    ])].filter(Boolean),
    [configuredProfiles, galleryImages, eventCategories]
  );
  useEffect(() => {
    setBulkCategory(previous => previous || categories[0] || '');
  }, [categories]);
  const years = [...new Set(galleryImages.map(image => image.year))].sort().reverse();
  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase();
    const inAlbum = activeAlbum ? new Set(activeAlbum.images.map(image => image.id)) : null;
    return galleryImages.filter(image => (!inAlbum || inAlbum.has(image.id)) && (category === 'all' || image.category === category) && (year === 'all' || image.year === year) && (state === 'all' || state === 'featured' && image.featured || state === 'broken' && failed.has(image.id)) && (!term || [image.title, image.category, image.subcategory, image.year].some(value => value?.toLowerCase().includes(term)))).sort((a, b) => sort === 'title' ? a.title.localeCompare(b.title) || a.id - b.id : sort === 'oldest' ? a.id - b.id : b.id - a.id);
  }, [galleryImages, activeAlbum, category, year, state, query, sort, failed]);
  const shownAlbums = useMemo(() => photoAlbums(filtered), [filtered]);
  const currentPage = Math.min(page, Math.max(0, Math.ceil(filtered.length / pageSize) - 1));
  const shown = filtered.slice(currentPage * pageSize, (currentPage + 1) * pageSize);
  const yearCount = years.length;
  const onHealth = useCallback((id: number, broken: boolean) => setFailed(previous => { if (previous.has(id) === broken) return previous; const next = new Set(previous); if (broken) next.add(id); else next.delete(id); return next; }), []);
  const run = async (action: () => Promise<void>) => { if (lock.current) return; lock.current = true; setBusy(true); setFormError(''); setFeedback(null); try { await action(); } catch (error) { const text = messageOf(error); setFormError(text); setFeedback({ text, error: true }); } finally { lock.current = false; setBusy(false); } };
  const clearFilters = () => { setQuery(''); setCategory('all'); setYear('all'); setState('all'); setAlbum(''); setPage(0); };
  const openPhoto = (image?: GalleryImage) => { setFormError(''); setEditor({ id: image?.id, draft: photoDraft(image, String(homepageSettings?.brand_year || 2026), categories[0] || 'Cultural') }); };
  const changeDraft = <K extends keyof PhotoDraft>(key: K, value: PhotoDraft[K]) => setEditor(previous => previous && ({ ...previous, draft: { ...previous.draft, [key]: value } }));
  const save = (event: FormEvent) => { event.preventDefault(); if (!editor) return; void run(async () => {
    const payload = validatePhoto(editor.draft); const needsApproval = await checkRequiresApproval();
    if (needsApproval) { const result = await submitForApproval('gallery_image', editor.id ? 'update' : 'create', payload, editor.id); if (!result.success) throw new Error(result.error); }
    else if (editor.id) await updateGalleryImage(editor.id, payload); else await addGalleryImage(payload);
    setEditor(null); setFeedback({ text: needsApproval ? 'Photo changes sent for owner approval.' : editor.id ? 'Photo details saved.' : 'Photo added to the library.' });
  }); };
  const remove = () => { if (!deleting) return; void run(async () => {
    const needsApproval = await checkRequiresApproval();
    if (needsApproval) { for (const id of deleting) { const result = await submitForApproval('gallery_image', 'delete', {}, id); if (!result.success) throw new Error(result.error); } }
    else if (deleting.length === 1) await deleteGalleryImage(deleting[0]); else if (bulkDeleteGalleryImages) await bulkDeleteGalleryImages(deleting); else for (const id of deleting) await deleteGalleryImage(id);
    setSelected(previous => new Set([...previous].filter(id => !deleting.includes(id)))); if (editor?.id && deleting.includes(editor.id)) setEditor(null); setDeleting(null); setFeedback({ text: needsApproval ? 'Removal sent for owner approval.' : 'Selected photo links removed. Original files are kept.' });
  }); };
  const feature = (ids: number[]) => void run(async () => {
    const needsApproval = await checkRequiresApproval();
    for (const id of ids) { if (needsApproval) { const result = await submitForApproval('gallery_image', 'update', { featured: true }, id); if (!result.success) throw new Error(result.error); } else await updateGalleryImage(id, { featured: true }); }
    setSelected(new Set()); setFeedback({ text: needsApproval ? 'Highlights sent for approval.' : `${ids.length} photos highlighted.` });
  });
  const assignCategory = (ids: number[], nextCategory: string) => {
    const targetCategory = nextCategory.trim();
    if (!ids.length || !targetCategory) return;
    void run(async () => {
      const needsApproval = await checkRequiresApproval();
      if (needsApproval) {
        for (const id of ids) {
          const result = await submitForApproval('gallery_image', 'update', { category: targetCategory }, id);
          if (!result.success) throw new Error(result.error);
        }
      } else if (bulkUpdateGalleryImages) {
        await bulkUpdateGalleryImages(ids, { category: targetCategory });
      } else {
        for (const id of ids) await updateGalleryImage(id, { category: targetCategory });
      }
      setSelected(new Set());
      setFeedback({
        text: needsApproval
          ? 'Category changes sent for approval.'
          : `${ids.length} photos moved to ${targetCategory}.`
      });
    });
  };
  const editedImage = galleryImages.find(image => image.id === editor?.id);
  const editorCategoryOptions = useMemo(
    () => editor?.draft.category && !categories.includes(editor.draft.category)
      ? [editor.draft.category, ...categories]
      : categories,
    [editor?.draft.category, categories]
  );
  const toggleSelected = (id: number) => setSelected(previous => { const next = new Set(previous); if (next.has(id)) next.delete(id); else next.add(id); return next; });
  const totalSelected = [...selected].filter(id => galleryImages.some(image => image.id === id));
  const filtersActive = query.trim() || category !== 'all' || year !== 'all' || state !== 'all';
  const pending = galleryLoading && !galleryImages.length;
  return <section className="gallery-library" aria-label="Gallery photo library">
    <header className="gallery-library-heading"><div><span className="gallery-eyebrow">THE FESTIVAL, COLLECTED.</span><h2>Your photo library<span>.</span></h2><p>{galleryImages.length.toLocaleString('en-IN')} photographs<span> / </span>{albums.length} albums<span> / </span>{yearCount} {yearCount === 1 ? 'edition' : 'editions'}</p></div><div><button type="button" className="gallery-button" disabled={busy} onClick={() => setPanel('drive')}><FolderIcon />Import from Drive</button><button type="button" className="gallery-button is-primary" disabled={busy} onClick={() => openPhoto()}><PlusIcon />Add photo</button></div></header>
    {feedback && <div className={`gallery-message${feedback.error ? ' is-error' : ''}`} role={feedback.error ? 'alert' : 'status'}><span>{feedback.text}</span><button type="button" aria-label="Dismiss gallery message" onClick={() => setFeedback(null)}><Cross2Icon /></button></div>}
    {galleryError && <div className="gallery-message is-error" role="alert"><span>{galleryError}</span><button type="button" onClick={() => void loadGalleryImages(true)}>Retry loading</button></div>}
    <div className="gallery-library-toolbar"><nav aria-label="Photo library view"><button type="button" aria-pressed={view === 'albums'} onClick={() => { setView('albums'); setAlbum(''); setPage(0); }}><FolderIcon />Albums<span>{albums.length}</span></button><button type="button" aria-pressed={view === 'photos'} onClick={() => { setView('photos'); setPage(0); }}><ImageIcon />Photos<span>{galleryImages.length.toLocaleString('en-IN')}</span></button></nav><div><button type="button" className="gallery-icon-button" aria-label="Library health and sources" onClick={() => setPanel('health')}><CheckCircledIcon /></button><button type="button" className="gallery-icon-button" aria-label="Gallery appearance settings" onClick={() => { setSettings(gallerySettings || {}); setPanel('settings'); }}><MixerHorizontalIcon /></button></div></div>
    <div className="gallery-library-filters"><label className="gallery-library-search"><MagnifyingGlassIcon /><span className="sr-only">Search photo library</span><input type="search" value={query} onChange={event => { setQuery(event.target.value); setPage(0); }} placeholder="Search a moment, album or event…" /></label><div><label><span className="sr-only">Filter gallery year</span><select value={year} onChange={event => { setYear(event.target.value); setPage(0); }}><option value="all">Every year</option>{years.map(value => <option key={value}>{value}</option>)}</select></label><label><span className="sr-only">Filter gallery category</span><select value={category} onChange={event => { setCategory(event.target.value); setPage(0); }}><option value="all">All categories</option>{categories.map(value => <option key={value}>{value}</option>)}</select></label><label><span className="sr-only">Filter gallery status</span><select value={state} onChange={event => { setState(event.target.value); setView('photos'); setPage(0); }}><option value="all">All photos</option><option value="featured">Highlights</option><option value="broken">Loading issues ({failed.size})</option></select></label></div></div>
    <div className="gallery-library-section-heading"><div>{activeAlbum && view === 'photos' ? <><button type="button" className="gallery-back-link" onClick={() => { setAlbum(''); setView('albums'); setPage(0); }}><ArrowLeftIcon />All albums</button><h3>{activeAlbum.name}<span>{filtered.length.toLocaleString('en-IN')} photos</span></h3></> : <><h3>{view === 'albums' ? 'A collection of good times' : 'Every frame, in one place'}</h3><p>{view === 'albums' ? 'Open an album to explore its photographs.' : 'Open a photo to preview it and edit its details.'}</p></>}</div><div>{filtersActive && <button type="button" className="gallery-toolbar-link" onClick={clearFilters}>Clear filters<Cross2Icon /></button>}{view === 'photos' && <>{activeAlbum && <button type="button" className="gallery-toolbar-link" onClick={() => { setSelecting(true); setSelected(new Set(filtered.map(image => image.id))); }}>Select album</button>}<button type="button" className={`gallery-button${selecting ? ' is-selected' : ''}`} onClick={() => { setSelecting(!selecting); if (selecting) setSelected(new Set()); }}><CheckIcon />{selecting ? 'Done selecting' : 'Select photos'}</button><label><span className="sr-only">Sort gallery photos</span><select value={sort} onChange={event => { setSort(event.target.value); setPage(0); }}><option value="newest">Newest first</option><option value="oldest">Oldest first</option><option value="title">By title</option></select></label></>}</div></div>
    {pending ? <div className="gallery-album-grid" aria-busy="true" aria-label="Loading photo library">{[0, 1, 2, 3, 4, 5].map(item => <div key={item} className="gallery-album-skeleton"><i /><span /><span /></div>)}</div> : view === 'albums' && shownAlbums.length ? <div className="gallery-album-grid">{shownAlbums.map((item, index) => <button type="button" className={`gallery-album${index === 0 && shownAlbums.length > 2 && !filtersActive ? ' gallery-album--lead' : ''}`} key={item.key} onClick={() => { setAlbum(item.key); setView('photos'); setPage(0); setSelected(new Set()); }}><div className="gallery-album__cover"><GalleryPhoto key={`${item.images[0].id}-${retryKey}`} src={item.images[0].src} width={index === 0 ? 960 : 640} onHealth={broken => onHealth(item.images[0].id, broken)} /><span className="gallery-album__year">{item.year}</span><span className="gallery-album__open"><ArrowTopRightIcon /></span>{index === 0 && <span className="gallery-album__caption">THE MOMENTS WE COME BACK TO</span>}</div><div className="gallery-album__details"><span><strong>{item.name}</strong><small>{item.category} <i /> {item.images.length.toLocaleString('en-IN')} photos</small></span><span>{String(index + 1).padStart(2, '0')}</span></div></button>)}</div> : view === 'photos' && shown.length ? <><div className="gallery-photo-grid">{shown.map(image => <article className={`gallery-library-photo${selected.has(image.id) ? ' is-selected' : ''}`} key={image.id}><button type="button" className="gallery-library-photo__open" aria-label={`${selecting ? 'Select' : 'Open'} ${image.title}`} aria-pressed={selecting ? selected.has(image.id) : undefined} onClick={() => selecting ? toggleSelected(image.id) : openPhoto(image)}><GalleryPhoto key={`${image.id}-${retryKey}`} src={image.src} alt={image.title} onHealth={broken => onHealth(image.id, broken)} />{selecting && <span className="gallery-library-photo__selection">{selected.has(image.id) && <CheckIcon />}</span>}{image.featured && <span className="gallery-library-photo__star" aria-label="Highlighted"><StarFilledIcon /></span>}<span className="gallery-library-photo__hover">{selecting ? 'Select photo' : 'Preview & edit'}<ArrowTopRightIcon /></span></button><div className="gallery-library-photo__details"><button type="button" onClick={() => openPhoto(image)}>{image.title}</button><span>{image.subcategory || image.category}<i />{image.year}</span></div></article>)}</div><footer className="gallery-library-pagination"><span>{currentPage * pageSize + 1}–{Math.min((currentPage + 1) * pageSize, filtered.length)} of {filtered.length.toLocaleString('en-IN')} photos</span><div>{selecting && <button type="button" className="gallery-toolbar-link" onClick={() => setSelected(previous => new Set([...previous, ...shown.map(image => image.id)]))}>Select this page</button>}<button type="button" className="gallery-icon-button" aria-label="Previous photo page" disabled={!currentPage} onClick={() => setPage(currentPage - 1)}><ChevronLeftIcon /></button><span>{currentPage + 1} / {Math.ceil(filtered.length / pageSize)}</span><button type="button" className="gallery-icon-button" aria-label="Next photo page" disabled={(currentPage + 1) * pageSize >= filtered.length} onClick={() => setPage(currentPage + 1)}><ChevronRightIcon /></button></div></footer></> : <div className="gallery-library-empty"><ImageIcon /><h3>{galleryError ? 'The library is temporarily unavailable' : filtersActive || activeAlbum ? 'No photographs here yet' : 'Your festival story starts here'}</h3><p>{filtersActive || activeAlbum ? 'Try another name, year or photo status.' : 'Add a photo or import a Drive folder to begin your collection.'}</p><button type="button" className="gallery-button" onClick={() => galleryError ? void loadGalleryImages(true) : filtersActive || activeAlbum ? clearFilters() : openPhoto()}>{galleryError ? 'Retry loading' : filtersActive || activeAlbum ? 'Clear filters' : 'Add the first photo'}</button></div>}
    <datalist id="gallery-category-options">{categories.map(value => <option key={value} value={value} />)}</datalist>
    <footer className="gallery-library-footer"><span>Made of moments. Kept for everyone.</span><a href="/gallery" target="_blank" rel="noopener noreferrer">View public gallery<ArrowTopRightIcon /></a></footer>
    {!!totalSelected.length && <div className="gallery-selection-bar"><span><CheckCircledIcon />{totalSelected.length} selected</span><div><div className="gallery-selection-category"><select aria-label="Move selected photos to category" value={bulkCategory} onChange={event => setBulkCategory(event.target.value)}>{categories.map(value => <option key={value} value={value}>{value}</option>)}</select><button type="button" disabled={busy || !bulkCategory.trim()} onClick={() => assignCategory(totalSelected, bulkCategory)}>Move category</button></div><button type="button" disabled={busy} onClick={() => feature(totalSelected)}><StarIcon />Highlight</button><button type="button" className="is-danger" disabled={busy} onClick={() => { setFormError(''); setDeleting(totalSelected); }}><TrashIcon />Remove</button><button type="button" aria-label="Clear selected photos" disabled={busy} onClick={() => setSelected(new Set())}><Cross2Icon /></button></div></div>}
    {editor && <GalleryDrawer title={editor.id ? 'A closer look' : 'Add a photograph'} description={editor.id ? 'Preview the original moment. Keep its details organised.' : 'Upload a photo or add an existing image link.'} onClose={() => setEditor(null)} busy={busy || uploading} footer={<><span>{editor.id ? `PHOTO #${editor.id}` : 'NEW PHOTOGRAPH'}</span><div><button type="button" className="gallery-button" disabled={busy || uploading} onClick={() => setEditor(null)}>Cancel</button><button type="submit" form="gallery-photo-form" className="gallery-button is-primary" disabled={busy || uploading}>{uploading ? 'Uploading…' : busy ? 'Saving…' : 'Save photo'}</button></div></>}>
      {editor.draft.src && <div className="gallery-inspector-preview"><GalleryPhoto key={`${editor.draft.src}-${retryKey}`} src={editor.draft.src} alt={editor.draft.title} width={1600} /><div><button type="button" className="gallery-button" onClick={() => setRetryKey(value => value + 1)}><ReloadIcon />Reload preview</button><a className="gallery-button" href={galleryImageUrl(editor.draft.src, 2400)} target="_blank" rel="noopener noreferrer"><ArrowTopRightIcon />Open photo</a></div></div>}
      <form id="gallery-photo-form" className="gallery-form" onSubmit={save}><label><span>Photo title *</span><input value={editor.draft.title} required disabled={busy || uploading} onChange={event => changeDraft('title', event.target.value)} placeholder="Give this moment a name" /></label><div className="gallery-form-pair"><label><span>Category *</span><select value={editor.draft.category} disabled={busy || uploading} required onChange={event => changeDraft('category', event.target.value)}>{editorCategoryOptions.map(value => <option key={value} value={value}>{value}</option>)}</select></label><label><span>Festival year *</span><input value={editor.draft.year} inputMode="numeric" maxLength={4} required disabled={busy || uploading} onChange={event => changeDraft('year', event.target.value)} /></label></div><label><span>Album name</span><input list="gallery-album-options" value={editor.draft.subcategory} disabled={busy || uploading} onChange={event => changeDraft('subcategory', event.target.value)} placeholder="Cultural night, opening ceremony…" /><datalist id="gallery-album-options">{[...new Set(albums.map(item => item.name))].map(value => <option key={value} value={value} />)}</datalist><small>Photos with the same album, category and year appear together.</small></label><label className="gallery-checkbox"><input type="checkbox" checked={editor.draft.featured} disabled={busy || uploading} onChange={event => changeDraft('featured', event.target.checked)} /><span><StarIcon />Highlight this photo<small>Make it available for featured gallery selections.</small></span></label><details className="gallery-photo-source" open={!editor.id}><summary>{editor.id ? 'Image source & replacement' : 'Upload or link a photo'}</summary><ImageUpload bucket="gallery-images" folder={editor.draft.year} currentImage={galleryImageUrl(editor.draft.src, 960)} onImageSelect={url => changeDraft('src', url)} onProcessingChange={setUploading} preserveExistingMedia /><label><span>Image URL or Drive photo link</span><input value={editor.draft.src} disabled={busy || uploading} onChange={event => changeDraft('src', event.target.value)} placeholder="https://…" /></label></details>{formError && <p className="gallery-message is-error" role="alert">{formError}</p>}</form>
      {editedImage && <div className="gallery-inspector-footer"><span>{photoSource(editedImage)}{driveFileId(editedImage.src) && <a href={`https://drive.google.com/file/d/${driveFileId(editedImage.src)}/view`} target="_blank" rel="noopener noreferrer">View in Drive<ArrowTopRightIcon /></a>}</span><button type="button" className="gallery-toolbar-link is-danger" disabled={busy || uploading} onClick={() => { setFormError(''); setDeleting([editedImage.id]); }}><TrashIcon />Remove from library</button></div>}
    </GalleryDrawer>}
    {deleting && <GalleryDrawer title={`Remove ${deleting.length === 1 ? 'this photo' : `${deleting.length} photos`}?`} description="This removes the selected links from the public gallery. Their original Drive or uploaded files are kept." busy={busy} onClose={() => setDeleting(null)} footer={<><span>{deleting.length} PHOTO {deleting.length === 1 ? 'LINK' : 'LINKS'}</span><div><button type="button" className="gallery-button" disabled={busy} onClick={() => setDeleting(null)}>Cancel</button><button type="button" className="gallery-button is-danger" disabled={busy} onClick={remove}>{busy ? 'Removing…' : 'Remove from gallery'}</button></div></>}><p className="gallery-removal-note">The gallery links cannot be restored automatically.</p>{formError && <p className="gallery-message is-error" role="alert">{formError}</p>}</GalleryDrawer>}
    {panel === 'drive' && <GalleryDrawer title="Bring your Drive albums in." description="A place for every folder and every festival memory." busy={importBusy} onClose={() => setPanel(null)}><GoogleDriveImporter onBusy={setImportBusy} onComplete={() => setFeedback({ text: 'Drive library refreshed.' })} /></GalleryDrawer>}
    {panel === 'health' && <GalleryDrawer title="Sources & library health" description="See where your photos come from and which ones need attention." onClose={() => setPanel(null)}><div className="gallery-health-list"><article><FolderIcon /><span>Google Drive<strong>{galleryImages.filter(image => driveFileId(image.src)).length.toLocaleString('en-IN')} photos linked</strong></span><CheckCircledIcon /></article><article><ImageIcon /><span>Preview loading<strong>{failed.size ? `${failed.size} viewed photos could not load` : 'No failures reported in viewed photos'}</strong></span><button type="button" className="gallery-button" onClick={() => { setFailed(new Set()); setRetryKey(value => value + 1); }}>Retry previews</button></article></div><p className="gallery-health-note">Drive previews use resized copies. Original links stay in the library, and unavailable photos can be retried. Only photos opened or displayed in this session are checked for loading errors.</p><button type="button" className="gallery-button" onClick={() => void run(async () => { await loadGalleryImages(true); setFeedback({ text: 'Library refresh requested.' }); })}><ReloadIcon />Refresh library data</button></GalleryDrawer>}
    {panel === 'settings' && <GalleryDrawer title="Gallery appearance" description="Adjust the public gallery's scroll and reveal behaviour." busy={busy} onClose={() => setPanel(null)} footer={<><span>PUBLIC GALLERY</span><div><button type="button" className="gallery-button" disabled={busy} onClick={() => setPanel(null)}>Cancel</button><button type="submit" form="gallery-settings-form" className="gallery-button is-primary" disabled={busy}>{busy ? 'Saving…' : 'Save settings'}</button></div></>}><form id="gallery-settings-form" className="gallery-form" onSubmit={event => { event.preventDefault(); void run(async () => { const needsApproval = await checkRequiresApproval(); if (needsApproval) { const result = await submitForApproval('gallery_settings', 'update', settings, 1); if (!result.success) throw new Error(result.error); } else await updateGallerySettings(settings); setPanel(null); setFeedback({ text: needsApproval ? 'Appearance changes sent for approval.' : 'Gallery appearance saved.' }); }); }}>{([{ key: 'scroll_per_item', name: 'Scroll distance per photo (px)', min: 100, max: 5000 }, { key: 'distance', name: 'Depth distance (px)', min: 0, max: 5000 }, { key: 'background_blur_px', name: 'Background blur (px)', min: 0, max: 200 }, { key: 'card_blur_max', name: 'Maximum photo blur (px)', min: 0, max: 50 }, { key: 'reveal_duration_ms', name: 'Reveal duration (ms)', min: 0, max: 10000 }] as const).map(field => <label key={field.key}><span>{field.name}</span><input type="number" min={field.min} max={field.max} value={settings[field.key] ?? 0} disabled={busy} onChange={event => setSettings(previous => ({ ...previous, [field.key]: Number(event.target.value) }))} /></label>)}<label className="gallery-checkbox"><input type="checkbox" checked={settings.reveal_enabled ?? true} disabled={busy} onChange={event => setSettings(previous => ({ ...previous, reveal_enabled: event.target.checked }))} /><span>Enable the opening reveal</span></label><label><span>Reveal direction</span><select value={settings.reveal_orientation || 'horizontal'} disabled={busy} onChange={event => setSettings(previous => ({ ...previous, reveal_orientation: event.target.value as 'horizontal' | 'vertical' }))}><option value="horizontal">Horizontal</option><option value="vertical">Vertical</option></select></label>{formError && <p className="gallery-message is-error" role="alert">{formError}</p>}</form></GalleryDrawer>}
  </section>;
};
