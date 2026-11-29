import React, { useCallback, useEffect, useId, useState } from 'react';
import styled from 'styled-components';
import { toast } from 'react-hot-toast';
import { AlertTriangle, ArrowDown, ArrowUp, LifeBuoy, Plus, Send, Trash2 } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { supportAPI, SUPPORT_MAX_STEPS, SUPPORT_MAX_IMAGES_PER_STEP } from '../services/api';
import { processTaskImageFiles } from '../utils/taskImages';
import TaskImageAttachZone from './TaskImageAttachZone';
import { StatusTag } from './TaskCard';

const newStep = () => ({ key: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, text: '', images: [] });
const EMPTY_FORM = { subject: '', description: '', images: [], steps: [] };
/** Must match the backend's accepted formats (SVG is rejected there). */
const STORABLE_IMAGE = /^data:image\/(png|jpe?g|gif|webp|bmp);/;

/* ------------------------------------------------------------------ layout */

const Page = styled.div`
  padding: 16px 20px 32px;
  max-width: 1200px;
  margin: 0 auto;
  display: grid;
  grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr);
  gap: 16px;
  align-items: start;

  @media (max-width: 960px) {
    grid-template-columns: minmax(0, 1fr);
  }

  @media (max-width: 768px) {
    padding: 12px;
  }
`;

const Card = styled.section`
  background: var(--wp-surface);
  backdrop-filter: var(--wp-glass-blur);
  -webkit-backdrop-filter: var(--wp-glass-blur);
  border: 1px solid var(--wp-border);
  border-radius: var(--wp-radius-lg);
  padding: 18px;
  display: flex;
  flex-direction: column;
  gap: 14px;
  min-width: 0;

  h2 {
    margin: 0;
    font-size: 15px;
    font-weight: 600;
    color: var(--wp-text);
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .hint {
    margin: -8px 0 0;
    font-size: 12.5px;
    color: var(--wp-text-subtle);
    line-height: 1.5;
  }
`;

const Field = styled.div`
  display: flex;
  flex-direction: column;
  gap: 6px;

  label,
  .label {
    font-size: 12px;
    font-weight: 600;
    color: var(--wp-text-muted);
  }

  .required {
    color: var(--wp-error);
    margin-left: 2px;
  }

  .step-note {
    margin-top: -4px;
    font-size: 12px;
    color: var(--wp-text-subtle);
  }
`;

const controlCss = `
  width: 100%;
  padding: 8px 10px;
  border: 1px solid var(--wp-input-border);
  border-radius: var(--wp-radius);
  background: var(--wp-input-bg);
  color: var(--wp-text);
  font: inherit;
  font-size: 13px;

  &::placeholder {
    color: var(--wp-input-placeholder);
  }

  &:focus {
    outline: none;
    border-color: var(--wp-primary);
    box-shadow: var(--wp-focus-ring);
  }
`;

const Input = styled.input`
  ${controlCss}
  height: 34px;
  padding-top: 0;
  padding-bottom: 0;
`;

const Textarea = styled.textarea`
  ${controlCss}
  min-height: ${(p) => p.$min || 96}px;
  resize: vertical;
  line-height: 1.5;
`;

const Button = styled.button`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  height: 32px;
  padding: 0 12px;
  border-radius: var(--wp-radius);
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  border: 1px solid var(--wp-border);
  background: var(--wp-surface);
  color: var(--wp-text);
  white-space: nowrap;

  &:hover:not(:disabled) {
    background: var(--wp-surface-2);
    border-color: var(--wp-border-strong);
  }

  &.primary {
    border-color: var(--wp-primary);
    background: var(--wp-primary);
    color: var(--wp-on-primary);

    &:hover:not(:disabled) {
      background: var(--wp-primary-hover);
      border-color: var(--wp-primary-hover);
    }
  }

  &:disabled {
    opacity: 0.6;
    cursor: not-allowed;
  }
`;

const IconButton = styled.button`
  width: 28px;
  height: 28px;
  display: inline-grid;
  place-items: center;
  border: none;
  border-radius: var(--wp-radius-sm);
  background: transparent;
  color: var(--wp-text-subtle);
  cursor: pointer;

  &:hover:not(:disabled) {
    background: var(--wp-hover);
    color: var(--wp-text);
  }

  &.danger:hover:not(:disabled) {
    color: var(--wp-error);
  }

  &:disabled {
    opacity: 0.35;
    cursor: not-allowed;
  }
`;

const StepList = styled.ol`
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 10px;
`;

const Step = styled.li`
  display: grid;
  grid-template-columns: 26px minmax(0, 1fr) auto;
  gap: 10px;
  padding: 12px;
  border: 1px solid var(--wp-border);
  border-radius: var(--wp-radius-lg);
  background: var(--wp-surface-2);

  .num {
    width: 26px;
    height: 26px;
    border-radius: 50%;
    display: grid;
    place-items: center;
    font-size: 12px;
    font-weight: 700;
    background: var(--wp-primary-muted);
    color: var(--wp-primary);
  }

  .body {
    display: flex;
    flex-direction: column;
    gap: 8px;
    min-width: 0;
  }

  .actions {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  @media (max-width: 520px) {
    grid-template-columns: minmax(0, 1fr) auto;

    .num {
      display: none;
    }
  }
`;

const Footer = styled.div`
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;

  .note {
    font-size: 12px;
    color: var(--wp-text-subtle);
  }
`;

const TicketList = styled.ul`
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
`;

const Ticket = styled.li`
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 12px 0;
  border-top: 1px solid var(--wp-border-subtle);

  &:first-child {
    border-top: none;
    padding-top: 0;
  }

  .row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }

  .subject {
    font-size: 13.5px;
    font-weight: 600;
    color: var(--wp-text);
    overflow-wrap: anywhere;
  }

  .meta {
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: 12px;
    color: var(--wp-text-subtle);
  }

  .swatch {
    width: 8px;
    height: 8px;
    border-radius: 2px;
    flex-shrink: 0;
  }
`;

const Notice = styled.div`
  display: flex;
  gap: 8px;
  align-items: flex-start;
  padding: 10px 12px;
  border: 1px solid var(--wp-warning-border);
  background: var(--wp-warning-bg);
  color: var(--wp-warning);
  border-radius: var(--wp-radius);
  font-size: 13px;
  line-height: 1.45;
`;

const Empty = styled.p`
  margin: 0;
  padding: 24px 8px;
  text-align: center;
  font-size: 13px;
  color: var(--wp-text-subtle);
`;

const dateFmt = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });

/* ------------------------------------------------------------------ page */

export default function SupportPage() {
  const uid = useId();
  const { user } = useAuth();
  // Admins can open the page to preview it; only linked clients can send.
  const isLinked = !!user?.supportProjectId;
  const [tickets, setTickets] = useState([]);
  const [ticketsLoading, setTicketsLoading] = useState(true);
  const [form, setForm] = useState(EMPTY_FORM);
  const [submitting, setSubmitting] = useState(false);

  const loadTickets = useCallback(async () => {
    try {
      const res = await supportAPI.listMyTickets();
      setTickets(res.data.tickets);
    } catch (err) {
      toast.error(err.message || 'Could not load your requests');
    } finally {
      setTicketsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadTickets();
  }, [loadTickets]);

  const setField = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  const updateStep = (key, patch) =>
    setForm((f) => ({
      ...f,
      steps: f.steps.map((s) =>
        s.key === key ? { ...s, ...(typeof patch === 'function' ? patch(s) : patch) } : s
      ),
    }));

  const addStep = () =>
    setForm((f) => (f.steps.length >= SUPPORT_MAX_STEPS ? f : { ...f, steps: [...f.steps, newStep()] }));

  const removeStep = (key) => setForm((f) => ({ ...f, steps: f.steps.filter((s) => s.key !== key) }));

  const moveStep = (index, delta) =>
    setForm((f) => {
      const steps = [...f.steps];
      const target = index + delta;
      if (target < 0 || target >= steps.length) return f;
      [steps[index], steps[target]] = [steps[target], steps[index]];
      return { ...f, steps };
    });

  const prepareImages = async (files, existingCount) => {
    const { items, errors } = await processTaskImageFiles(files, existingCount);
    errors.forEach((m) => toast.error(m));
    return items.filter((it) => {
      const ok = STORABLE_IMAGE.test(it.dataUrl);
      if (!ok) toast.error(`${it.name}: use a JPG, PNG, GIF or WebP image`);
      return ok;
    });
  };

  const attachToDescription = async (files) => {
    const usable = await prepareImages(files, form.images.length);
    if (usable.length) {
      setForm((f) => ({ ...f, images: [...f.images, ...usable].slice(0, SUPPORT_MAX_IMAGES_PER_STEP) }));
    }
  };

  const attachToStep = async (step, files) => {
    const usable = await prepareImages(files, step.images.length);
    if (usable.length) {
      updateStep(step.key, (s) => ({
        images: [...s.images, ...usable].slice(0, SUPPORT_MAX_IMAGES_PER_STEP),
      }));
    }
  };

  const filledSteps = form.steps.filter((s) => s.text.trim() || s.images.length).length;
  const hasContent = !!form.description.trim() || form.images.length > 0 || filledSteps > 0;
  const canSubmit = isLinked && !!form.subject.trim() && hasContent && !submitting;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!canSubmit) return;
    setSubmitting(true);
    try {
      const res = await supportAPI.createTicket({
        subject: form.subject,
        description: form.description,
        images: form.images.map((img) => img.dataUrl),
        steps: form.steps.map((s) => ({ text: s.text, images: s.images.map((img) => img.dataUrl) })),
      });
      const n = res.data.ticket.taskCount;
      toast.success(n > 1 ? `Request sent (${n} steps)` : 'Request sent');
      setForm(EMPTY_FORM);
      loadTickets();
    } catch (err) {
      toast.error(err.message || 'Could not send your request');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Page>
      <Card as="form" onSubmit={handleSubmit} aria-labelledby={`${uid}-title`}>
        <h2 id={`${uid}-title`}>
          <LifeBuoy size={16} />
          New support request
        </h2>
        <p className="hint">
          Describe what you need and attach photos. If there are several things to do, add them as
          steps: each step is handled as its own task.
        </p>

        {!isLinked && (
          <Notice role="status">
            <AlertTriangle size={15} style={{ flexShrink: 0, marginTop: 1 }} />
            Your account isn't linked to a project yet, so requests can't be sent. Please contact your
            administrator.
          </Notice>
        )}

        <Field>
          <label htmlFor={`${uid}-subject`}>
            What do you need help with?<span className="required">*</span>
          </label>
          <Input
            id={`${uid}-subject`}
            value={form.subject}
            onChange={setField('subject')}
            maxLength={140}
            placeholder="e.g. Update the homepage banner"
            disabled={submitting}
            required
          />
        </Field>

        <Field>
          <label htmlFor={`${uid}-desc`}>Description</label>
          <Textarea
            id={`${uid}-desc`}
            value={form.description}
            onChange={setField('description')}
            maxLength={20000}
            placeholder="Explain the request in your own words…"
            disabled={submitting}
          />
          <TaskImageAttachZone
            compact
            attachments={form.images}
            onFilesSelected={attachToDescription}
            onRemove={(id) => setForm((f) => ({ ...f, images: f.images.filter((img) => img.id !== id) }))}
            disabled={submitting}
          />
        </Field>

        <Field>
          <span className="label" id={`${uid}-steps`}>
            Steps {form.steps.length > 0 && `(${form.steps.length}/${SUPPORT_MAX_STEPS})`}
          </span>
          <span className="step-note">Optional. Each step becomes a separate task.</span>
          {form.steps.length > 0 && (
            <StepList aria-labelledby={`${uid}-steps`}>
              {form.steps.map((step, i) => (
                <Step key={step.key}>
                  <span className="num" aria-hidden>
                    {i + 1}
                  </span>
                  <div className="body">
                    <Textarea
                      $min={60}
                      value={step.text}
                      onChange={(e) => updateStep(step.key, { text: e.target.value })}
                      maxLength={2000}
                      placeholder={i === 0 ? 'e.g. First do this…' : 'Then…'}
                      aria-label={`Step ${i + 1}`}
                      disabled={submitting}
                    />
                    <TaskImageAttachZone
                      compact
                      attachments={step.images}
                      onFilesSelected={(files) => attachToStep(step, files)}
                      onRemove={(id) =>
                        updateStep(step.key, (s) => ({ images: s.images.filter((img) => img.id !== id) }))
                      }
                      disabled={submitting}
                    />
                  </div>
                  <div className="actions">
                    <IconButton
                      type="button"
                      onClick={() => moveStep(i, -1)}
                      disabled={submitting || i === 0}
                      aria-label={`Move step ${i + 1} up`}
                    >
                      <ArrowUp size={14} />
                    </IconButton>
                    <IconButton
                      type="button"
                      onClick={() => moveStep(i, 1)}
                      disabled={submitting || i === form.steps.length - 1}
                      aria-label={`Move step ${i + 1} down`}
                    >
                      <ArrowDown size={14} />
                    </IconButton>
                    <IconButton
                      type="button"
                      className="danger"
                      onClick={() => removeStep(step.key)}
                      disabled={submitting}
                      aria-label={`Remove step ${i + 1}`}
                    >
                      <Trash2 size={14} />
                    </IconButton>
                  </div>
                </Step>
              ))}
            </StepList>
          )}
          <div>
            <Button
              type="button"
              onClick={addStep}
              disabled={submitting || form.steps.length >= SUPPORT_MAX_STEPS}
            >
              <Plus size={14} />
              Add step
            </Button>
          </div>
        </Field>

        <Footer>
          <span className="note">
            {!hasContent
              ? 'Add a description, a photo, or at least one step.'
              : filledSteps > 1
                ? `Will create ${filledSteps} tasks, one per step.`
                : ''}
          </span>
          <Button type="submit" className="primary" disabled={!canSubmit}>
            <Send size={14} />
            {submitting ? 'Sending…' : 'Send request'}
          </Button>
        </Footer>
      </Card>

      <Card aria-labelledby={`${uid}-mine`}>
        <h2 id={`${uid}-mine`}>My requests</h2>
        {ticketsLoading ? (
          <Empty>Loading…</Empty>
        ) : tickets.length === 0 ? (
          <Empty>You haven't sent any requests yet.</Empty>
        ) : (
          <TicketList>
            {tickets.map((t) => (
              <Ticket key={t.id}>
                <div className="row">
                  <span className="subject">{t.subject}</span>
                  <StatusTag $color={t.isResolved ? 'var(--wp-success)' : t.statusColor}>
                    <span className="dot" aria-hidden />
                    {t.isResolved ? 'Resolved' : t.status}
                  </StatusTag>
                </div>
                <div className="meta">
                  {dateFmt.format(new Date(t.createdAt))}
                  {t.stepCount > 1 && ` · ${t.stepCount} steps`}
                </div>
              </Ticket>
            ))}
          </TicketList>
        )}
      </Card>
    </Page>
  );
}
