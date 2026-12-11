import { useMemo, useRef, useState } from 'react';
import { ArrowDownIcon, ArrowUpIcon, CheckIcon, LayersIcon, MagnifyingGlassIcon, Pencil2Icon, PlusIcon, TrashIcon } from '@radix-ui/react-icons';
import { useData } from '../../context/DataContext';
import { useApprovals } from '../../hooks/useApprovals';
import type { EventCategory } from '../../types/data';
import { EventAdminDialog } from './events/EventAdminDialog';
import { EditorField } from './events/EventEditorDialog';
import '../../styles/EventsAdmin.css';
import '../../styles/EventCategoriesAdmin.css';

const COLORS = ['#426b52', '#b88b4c', '#637f9a', '#a96364', '#668774', '#887a58'];
const EMPTY_EVENTS: never[] = [];
const EMPTY_CATEGORIES: EventCategory[] = [];
const EMPTY_GALLERY: never[] = [];

export const EventCategoriesManagement = () => {
  const {
    eventCategories = EMPTY_CATEGORIES,
    events = EMPTY_EVENTS,
    galleryImages = EMPTY_GALLERY,
    gallerySettings = null,
    addEventCategory,
    updateEventCategory,
    deleteEventCategory,
    reorderEventCategories,
    updateGallerySettings,
    bulkUpdateGalleryImages,
  } = useData();
  const { checkRequiresApproval, submitForApproval } = useApprovals();
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState<EventCategory | 'new' | null>(null);
  const [nameInput, setNameInput] = useState('');
  const [deleting, setDeleting] = useState<EventCategory | null>(null);
  const [order, setOrder] = useState<number[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const lock = useRef(false);

  const categoryOrder = (category: EventCategory) => {
    const raw = category.order_position ?? (category as EventCategory & { display_order?: number }).display_order;
    return raw == null ? Number.MAX_SAFE_INTEGER : Number(raw);
  };

  const sorted = useMemo(
    () => [...eventCategories].sort((a, b) => categoryOrder(a) - categoryOrder(b) || a.id - b.id),
    [eventCategories]
  );

  const counts = (name: string) =>
    events.filter(event => String(event.category || '').trim().toLowerCase() === name.trim().toLowerCase()).length;

  const galleryCounts = (name: string) =>
    galleryImages.filter(image => String(image.category || '').trim().toLowerCase() === name.trim().toLowerCase()).length;

  const rows = (order
    ? order.map(id => eventCategories.find(row => row.id === id)).filter((row): row is EventCategory => !!row)
    : sorted
  ).filter(row => order || row.name.toLowerCase().includes(query.trim().toLowerCase()));

  const start = (category: EventCategory | 'new') => {
    setEditing(category);
    setNameInput(category === 'new' ? '' : category.name || '');
    setError('');
  };

  const run = async (action: () => Promise<void>) => {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await action();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Changes could not save. Please try again.');
    } finally {
      setBusy(false);
      lock.current = false;
    }
  };

  const save = async () => {
    const trimmedName = nameInput.trim();
    if (!trimmedName) {
      setError('Enter a category name.');
      return;
    }
    if (eventCategories.some(row => (editing === 'new' || row.id !== editing?.id) && row.name.trim().toLowerCase() === trimmedName.toLowerCase())) {
      setError('A category with this name already exists.');
      return;
    }

    await run(async () => {
      const existingCategory = editing === 'new' ? null : editing;
      const existingDesc = existingCategory?.description?.trim();
      const prevName = existingCategory?.name?.trim() || '';
      const payload = {
        name: trimmedName,
        description: existingDesc && existingDesc !== prevName ? existingDesc : trimmedName,
        color: existingCategory?.color || COLORS[eventCategories.length % COLORS.length],
      };

      if (await checkRequiresApproval()) {
        const result = await submitForApproval(
          'event_category',
          editing === 'new' ? 'create' : 'update',
          payload,
          editing === 'new' ? undefined : editing?.id
        );
        if (!result.success) throw new Error(result.error || 'The request could not be submitted.');
        setMessage('Category submitted for owner approval.');
      } else {
        if (editing === 'new') {
          await addEventCategory(payload);
        } else if (editing) {
          await updateEventCategory(editing.id, payload);
          if (prevName && prevName !== trimmedName) {
            const matchingGalleryIds = galleryImages
              .filter(image => String(image.category || '').trim().toLowerCase() === prevName.toLowerCase())
              .map(image => image.id);
            if (matchingGalleryIds.length > 0 && bulkUpdateGalleryImages) {
              await bulkUpdateGalleryImages(matchingGalleryIds, { category: trimmedName });
            }
            if (Array.isArray(gallerySettings?.profile_categories) && updateGallerySettings) {
              const updatedProfiles = gallerySettings.profile_categories.map(item =>
                String(item.id || '').trim().toLowerCase() === prevName.toLowerCase()
                  ? { ...item, id: trimmedName, ...(String(item.label || '').trim().toLowerCase() === prevName.toLowerCase() ? { label: trimmedName } : {}) }
                  : item
              );
              await updateGallerySettings({ profile_categories: updatedProfiles });
            }
          }
        }
        setMessage('Category saved.');
      }
      setEditing(null);
    });
  };

  const remove = async () => {
    if (!deleting) return;
    await run(async () => {
      if (await checkRequiresApproval()) {
        const result = await submitForApproval('event_category', 'delete', {}, deleting.id);
        if (!result.success) throw new Error(result.error);
        setMessage('Deletion submitted for owner approval.');
      } else {
        await deleteEventCategory(deleting.id);
        setMessage('Category deleted.');
      }
      setDeleting(null);
    });
  };

  const move = (index: number, delta: number) =>
    setOrder(previous => {
      if (!previous || index + delta < 0 || index + delta >= previous.length) return previous;
      const next = [...previous];
      [next[index], next[index + delta]] = [next[index + delta], next[index]];
      return next;
    });

  const saveOrder = () =>
    run(async () => {
      if (await checkRequiresApproval()) throw new Error('Category ordering requires direct management access.');
      if (!order || !(await reorderEventCategories(order))) throw new Error('Order could not save. Your arrangement is kept for retry.');
      setOrder(null);
      setMessage('Category order saved.');
    });

  return (
    <section className="events-admin-workspace categories-admin" aria-label="Global categories management">
      <header className="events-admin-heading">
        <div>
          <span>GLOBAL / CATEGORIES</span>
          <h2>Categories across your site</h2>
          <p>Create category names here — used across Events, Gallery, Schedule and Homepage.</p>
        </div>
        <button type="button" className="event-admin-button is-primary" disabled={busy || !!order} onClick={() => start('new')}>
          <PlusIcon />Add category
        </button>
      </header>

      <div className="categories-admin-overview">
        <span><LayersIcon /><strong>{eventCategories.length}</strong>Global categories</span>
        <span><strong>{events.length}</strong>Events</span>
        <span><strong>{galleryImages.length.toLocaleString('en-IN')}</strong>Gallery photos</span>
        <p>Available in Event &amp; Gallery dropdowns automatically.</p>
      </div>

      {error && !editing && !deleting && <p className="event-admin-feedback is-error" role="alert">{error}</p>}
      {message && <p className="event-admin-feedback" role="status">{message}</p>}

      <div className="categories-admin-toolbar">
        <label className="events-admin-search">
          <MagnifyingGlassIcon />
          <span className="sr-only">Search categories</span>
          <input type="search" value={query} disabled={!!order} placeholder="Find a category…" onChange={event => setQuery(event.target.value)} />
        </label>
        {order ? (
          <div>
            <button type="button" className="event-admin-button is-secondary" disabled={busy} onClick={() => { setOrder(null); setError(''); }}>
              Cancel order
            </button>
            <button type="button" className="event-admin-button is-primary" disabled={busy} onClick={() => void saveOrder()}>
              <CheckIcon />{busy ? 'Saving…' : 'Save order'}
            </button>
          </div>
        ) : (
          <button type="button" className="event-admin-button is-secondary" disabled={busy || eventCategories.length < 2} onClick={() => { setOrder(sorted.map(row => row.id)); setError(''); }}>
            <LayersIcon />Arrange categories
          </button>
        )}
      </div>

      <div className="categories-admin-list">
        {rows.map((category, index) => (
          <article key={category.id}>
            <span className="categories-admin-number">{String(index + 1).padStart(2, '0')}</span>
            <span className="categories-admin-swatch" style={{ background: /^#[a-f0-9]{6}$/i.test(category.color) ? category.color : COLORS[0] }} aria-hidden="true">
              <LayersIcon />
            </span>
            <div className="categories-admin-copy">
              <h3>{category.name}</h3>
              <span>{counts(category.name)} linked events<i />{galleryCounts(category.name)} gallery photos</span>
            </div>
            <div className="categories-admin-actions">
              {order ? (
                <>
                  <button type="button" className="event-admin-icon" aria-label={'Move ' + category.name + ' up'} disabled={busy || index === 0} onClick={() => move(index, -1)}>
                    <ArrowUpIcon />
                  </button>
                  <button type="button" className="event-admin-icon" aria-label={'Move ' + category.name + ' down'} disabled={busy || index === rows.length - 1} onClick={() => move(index, 1)}>
                    <ArrowDownIcon />
                  </button>
                </>
              ) : (
                <>
                  <button type="button" className="event-admin-button is-secondary" aria-label={'Edit ' + category.name} disabled={busy} onClick={() => start(category)}>
                    <Pencil2Icon />Edit
                  </button>
                  <button type="button" className="event-admin-icon is-danger" aria-label={'Delete ' + category.name} disabled={busy} onClick={() => { setDeleting(category); setError(''); }}>
                    <TrashIcon />
                  </button>
                </>
              )}
            </div>
          </article>
        ))}
      </div>

      {!rows.length && (
        <div className="events-admin-empty">
          <LayersIcon />
          <h3>{eventCategories.length ? 'No categories match' : 'Give your festival some structure'}</h3>
          <p>{eventCategories.length ? 'Try another name.' : 'Add your first category to populate Events and Gallery dropdowns.'}</p>
          <button type="button" className="event-admin-button is-secondary" onClick={() => eventCategories.length ? setQuery('') : start('new')}>
            {eventCategories.length ? 'Clear search' : 'Add first category'}
          </button>
        </div>
      )}

      {editing && (
        <EventAdminDialog
          title={editing === 'new' ? 'Add category' : 'Edit category'}
          description="Category name shared across Events, Gallery and Homepage."
          busy={busy}
          onClose={() => setEditing(null)}
          footer={
            <>
              <span>Changes apply after saving.</span>
              <div>
                <button type="button" className="event-admin-button is-secondary" disabled={busy} onClick={() => setEditing(null)}>Cancel</button>
                <button type="submit" form="category-editor" className="event-admin-button is-primary" disabled={busy}>
                  <CheckIcon />{busy ? 'Saving…' : 'Save category'}
                </button>
              </div>
            </>
          }
        >
          <div className="event-admin-dialog__body">
            {error && <p className="event-admin-feedback is-error" role="alert">{error}</p>}
            <form id="category-editor" onSubmit={event => { event.preventDefault(); void save(); }}>
              <fieldset disabled={busy}>
                <EditorField label="Category name">
                  <input value={nameInput} onChange={event => setNameInput(event.target.value)} placeholder="e.g. Cultural" autoFocus />
                </EditorField>
              </fieldset>
            </form>
          </div>
        </EventAdminDialog>
      )}

      {deleting && (
        <EventAdminDialog
          title="Delete category?"
          description={deleting.name}
          busy={busy}
          onClose={() => setDeleting(null)}
          footer={
            <>
              <span>This action cannot be undone.</span>
              <div>
                <button type="button" className="event-admin-button is-secondary" disabled={busy} onClick={() => setDeleting(null)}>Cancel</button>
                <button type="button" className="event-admin-button is-danger" disabled={busy} onClick={() => void remove()}>Delete category</button>
              </div>
            </>
          }
        >
          <div className="event-admin-dialog__body">
            <p>{counts(deleting.name)} events currently use this category. Deleting moves them to the next active category.</p>
            {error && <p role="alert" className="event-admin-feedback is-error">{error}</p>}
          </div>
        </EventAdminDialog>
      )}
    </section>
  );
};
