import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import styled from 'styled-components';
import { toast } from 'react-hot-toast';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  ChevronDown,
  Circle,
  Inbox,
  ListChecks,
  Plus,
  Send,
  Trash2,
} from 'lucide-react';
import { SupportTicketsSkeleton } from './AppLoader';
import { useAuth } from '../contexts/AuthContext';
import { supportAPI, SUPPORT_MAX_STEPS, SUPPORT_MAX_IMAGES_PER_STEP } from '../services/api';
import { processTaskImageFiles } from '../utils/taskImages';
import TaskImageAttachZone from './TaskImageAttachZone';
import { StatusTag } from './TaskCard';

const newStep = () => ({ key: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, text: '', images: [] });
/** A request always starts with one issue; more can be added. */
const emptyForm = () => ({ subject: '', steps: [newStep()] });
/** Must match the backend's accepted formats (SVG is rejected there). */
const STORABLE_IMAGE = /^data:image\/(png|jpe?g|gif|webp|bmp);/;

/* ------------------------------------------------------------------ layout */

const Page = styled.div`
  padding: 24px 20px 40px;
  max-width: 1180px;
  margin: 0 auto;
  display: grid;
  grid-template-columns: minmax(0, 1.5fr) minmax(0, 1fr);
  grid-template-areas:
    'hero hero'
    'form list';
  gap: 20px;
  align-items: start;

  @media (max-width: 960px) {
    grid-template-columns: minmax(0, 1fr);
    grid-template-areas: 'hero' 'form' 'list';
  }

  @media (max-width: 768px) {
    padding: 16px 12px 32px;
    gap: 14px;
  }
`;

const Hero = styled.header`
  grid-area: hero;
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 16px;
  flex-wrap: wrap;

  h1 {
    margin: 0;
    font-size: 24px;
    font-weight: 700;
    letter-spacing: -0.02em;
    color: var(--wp-text);
  }

  p {
    margin: 4px 0 0;
    font-size: 14px;
    color: var(--wp-text-muted);
  }

  .stats {
    display: flex;
    gap: 8px;
  }

  .stat {
    display: inline-flex;
    align-items: baseline;
    gap: 6px;
    padding: 8px 12px;
    border-radius: 12px;
    border: 1px solid var(--wp-border);
    background: var(--wp-surface);
    backdrop-filter: var(--wp-glass-blur);
    -webkit-backdrop-filter: var(--wp-glass-blur);
    font-size: 12px;
    color: var(--wp-text-muted);

    strong {
      font-size: 18px;
      font-weight: 700;
      color: var(--wp-text);
      font-variant-numeric: tabular-nums;
    }
  }
`;

const Card = styled.section`
  background: var(--wp-surface);
  backdrop-filter: var(--wp-glass-blur);
  -webkit-backdrop-filter: var(--wp-glass-blur);
  border: 1px solid var(--wp-border);
  border-radius: var(--wp-radius-lg);
  box-shadow: var(--wp-shadow-sm);
  min-width: 0;
`;

const FormCard = styled(Card)`
  grid-area: form;
  display: flex;
  flex-direction: column;
`;

const CardHead = styled.div`
  padding: 18px 20px 0;

  h2 {
    margin: 0;
    font-size: 15px;
    font-weight: 600;
    color: var(--wp-text);
  }

  p {
    margin: 4px 0 0;
    font-size: 13px;
    color: var(--wp-text-subtle);
    line-height: 1.5;
  }
`;

/* -------------------------------------------------------- numbered sections */

const Sections = styled.ol`
  list-style: none;
  margin: 0;
  padding: 18px 20px 4px;
`;

const Section = styled.li`
  position: relative;
  display: grid;
  grid-template-columns: 28px minmax(0, 1fr);
  column-gap: 14px;
  padding-bottom: 22px;

  /* rail linking the numbered sections */
  &:not(:last-child)::before {
    content: '';
    position: absolute;
    left: 13.5px;
    top: 34px;
    bottom: 6px;
    width: 1px;
    background: var(--wp-border);
  }

  .num {
    width: 28px;
    height: 28px;
    border-radius: 50%;
    display: grid;
    place-items: center;
    font-size: 12px;
    font-weight: 700;
    color: ${({ $done }) => ($done ? '#fff' : 'var(--wp-primary)')};
    background: ${({ $done }) => ($done ? 'var(--wp-success)' : 'var(--wp-primary-muted)')};
    border: 1px solid ${({ $done }) => ($done ? 'transparent' : 'var(--wp-primary-border)')};
    transition: background var(--wp-dur) var(--wp-ease-out), color var(--wp-dur) var(--wp-ease-out);
  }

  .head {
    min-height: 28px;
    display: flex;
    flex-direction: column;
    justify-content: center;
    margin-bottom: 10px;
  }

  .title {
    font-size: 14px;
    font-weight: 600;
    color: var(--wp-text);
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .help {
    margin-top: 2px;
    font-size: 12.5px;
    color: var(--wp-text-subtle);
    line-height: 1.45;
  }

  .body {
    grid-column: 2;
    display: flex;
    flex-direction: column;
    gap: 8px;
    min-width: 0;
  }

  .required {
    color: var(--wp-error);
  }

  @media (max-width: 520px) {
    grid-template-columns: 24px minmax(0, 1fr);
    column-gap: 10px;

    .num {
      width: 24px;
      height: 24px;
    }
    &:not(:last-child)::before {
      left: 11.5px;
      top: 30px;
    }
  }
`;

const controlCss = `
  width: 100%;
  padding: 8px 12px;
  border: 1px solid var(--wp-input-border);
  border-radius: 10px;
  background: var(--wp-input-bg);
  color: var(--wp-text);
  font: inherit;
  font-size: 13.5px;
  transition: border-color var(--wp-dur-fast) var(--wp-ease-out), box-shadow var(--wp-dur-fast) var(--wp-ease-out);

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
  height: 40px;
  padding-top: 0;
  padding-bottom: 0;
`;

const Textarea = styled.textarea`
  ${controlCss}
  min-height: ${(p) => p.$min || 110}px;
  resize: vertical;
  line-height: 1.55;
`;

const Counter = styled.span`
  align-self: flex-end;
  margin-top: -2px;
  font-size: 11px;
  color: var(--wp-text-subtle);
  font-variant-numeric: tabular-nums;
`;

/* ------------------------------------------------------------------- steps */

const StepList = styled.ol`
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 10px;
`;

const Step = styled.li`
  border: 1px solid ${({ $single }) => ($single ? 'transparent' : 'var(--wp-border)')};
  border-radius: 12px;
  background: ${({ $single }) => ($single ? 'transparent' : 'var(--wp-surface-2)')};
  padding: ${({ $single }) => ($single ? '0' : '10px 12px 12px')};
  display: flex;
  flex-direction: column;
  gap: 8px;
  animation: wp-rise 280ms var(--wp-ease-out) both;

  &:focus-within {
    border-color: ${({ $single }) => ($single ? 'transparent' : 'var(--wp-primary-border)')};
  }

  .step-head {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .badge {
    display: inline-flex;
    align-items: center;
    height: 22px;
    padding: 0 8px;
    border-radius: 999px;
    font-size: 11.5px;
    font-weight: 700;
    color: var(--wp-primary);
    background: var(--wp-primary-muted);
  }

  .spacer {
    flex: 1;
  }

  .actions {
    display: flex;
    gap: 2px;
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

const AddStep = styled.button`
  width: 100%;
  height: 44px;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 0 14px;
  border: 1px dashed var(--wp-border-strong);
  border-radius: 12px;
  background: transparent;
  color: var(--wp-text-muted);
  font: inherit;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  transition: border-color var(--wp-dur-fast) var(--wp-ease-out), color var(--wp-dur-fast) var(--wp-ease-out),
    background var(--wp-dur-fast) var(--wp-ease-out);

  .count {
    margin-left: auto;
    font-weight: 500;
    font-size: 12px;
    color: var(--wp-text-subtle);
    font-variant-numeric: tabular-nums;
  }

  &:hover:not(:disabled) {
    border-color: var(--wp-primary);
    color: var(--wp-primary);
    background: var(--wp-primary-muted);
  }

  &:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }
`;

/* ------------------------------------------------------------------ footer */

const Footer = styled.div`
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
  padding: 14px 20px;
  border-top: 1px solid var(--wp-border);
  background: var(--wp-surface-2);
  border-radius: 0 0 var(--wp-radius-lg) var(--wp-radius-lg);

  .note {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-size: 12.5px;
    color: var(--wp-text-subtle);
  }

  .note.ready {
    color: var(--wp-text-muted);
  }
`;

const SendButton = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 8px;
  height: 38px;
  padding: 0 18px;
  border: none;
  border-radius: 10px;
  background: var(--wp-primary);
  color: var(--wp-on-primary);
  font: inherit;
  font-size: 13.5px;
  font-weight: 600;
  cursor: pointer;
  transition: background var(--wp-dur-fast) var(--wp-ease-out), transform var(--wp-dur-fast) var(--wp-ease-out);

  &:hover:not(:disabled) {
    background: var(--wp-primary-hover);
    transform: translateY(-1px);
  }

  &:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
`;

const Notice = styled.div`
  margin: 14px 20px 0;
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

/* ---------------------------------------------------------------- requests */

const ListCard = styled(Card)`
  grid-area: list;
  position: sticky;
  top: 16px;
  overflow: hidden;

  @media (max-width: 960px) {
    position: static;
  }
`;

const ListHead = styled.div`
  padding: 18px 20px 12px;
  display: flex;
  flex-direction: column;
  gap: 12px;

  h2 {
    margin: 0;
    font-size: 15px;
    font-weight: 600;
    color: var(--wp-text);
  }
`;

const Segments = styled.div`
  display: grid;
  grid-auto-flow: column;
  grid-auto-columns: 1fr;
  padding: 3px;
  border-radius: 10px;
  background: var(--wp-surface-3);
`;

const Segment = styled.button`
  height: 28px;
  border: none;
  border-radius: 8px;
  background: ${({ $active }) => ($active ? 'var(--wp-surface-elevated)' : 'transparent')};
  box-shadow: ${({ $active }) => ($active ? 'var(--wp-shadow-sm)' : 'none')};
  color: ${({ $active }) => ($active ? 'var(--wp-text)' : 'var(--wp-text-muted)')};
  font: inherit;
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;
  white-space: nowrap;

  .n {
    margin-left: 5px;
    font-weight: 500;
    color: var(--wp-text-subtle);
  }
`;

const TicketList = styled.ul`
  list-style: none;
  margin: 0;
  padding: 0 10px 10px;
  display: flex;
  flex-direction: column;
  gap: 4px;
  max-height: calc(100dvh - 300px);
  min-height: 120px;
  overflow-y: auto;

  @media (max-width: 960px) {
    max-height: none;
  }
`;

const Ticket = styled.li`
  border-radius: 12px;
  border: 1px solid ${({ $open }) => ($open ? 'var(--wp-border-strong)' : 'transparent')};
  background: ${({ $open }) => ($open ? 'var(--wp-surface-2)' : 'transparent')};
  transition: background var(--wp-dur-fast) var(--wp-ease-out), border-color var(--wp-dur-fast) var(--wp-ease-out);

  &:hover {
    background: var(--wp-surface-2);
  }

  .head {
    width: 100%;
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    gap: 6px 10px;
    padding: 12px 10px;
    border: none;
    background: none;
    color: inherit;
    font: inherit;
    text-align: left;
    border-radius: 12px;
  }

  button.head {
    cursor: pointer;
  }

  .subject {
    font-size: 13.5px;
    font-weight: 600;
    color: var(--wp-text);
    overflow-wrap: anywhere;
  }

  .right {
    display: inline-flex;
    align-items: center;
    gap: 4px;
  }

  .chev {
    color: var(--wp-text-subtle);
    transition: transform var(--wp-dur) var(--wp-ease-out);
    transform: rotate(${({ $open }) => ($open ? '180deg' : '0deg')});
  }

  .meta {
    grid-column: 1 / -1;
    display: flex;
    align-items: center;
    gap: 10px;
    font-size: 12px;
    color: var(--wp-text-subtle);
  }

  .progress {
    flex: 1;
    max-width: 140px;
    height: 4px;
    border-radius: 999px;
    background: var(--wp-surface-3);
    overflow: hidden;

    span {
      display: block;
      height: 100%;
      border-radius: inherit;
      background: var(--wp-success);
      transition: width var(--wp-dur-slow) var(--wp-ease-out);
    }
  }

  .steps {
    list-style: none;
    margin: 0;
    padding: 2px 12px 12px;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .step {
    display: grid;
    grid-template-columns: 16px minmax(0, 1fr) auto;
    align-items: start;
    gap: 8px;
    font-size: 12.5px;
    color: var(--wp-text);

    svg {
      margin-top: 1px;
    }
    .done-icon {
      color: var(--wp-success);
    }
    .todo-icon {
      color: var(--wp-text-subtle);
    }
    .text {
      overflow-wrap: anywhere;
    }
    .text.done {
      color: var(--wp-text-subtle);
      text-decoration: line-through;
    }
    .state {
      font-size: 11px;
      color: var(--wp-text-subtle);
      white-space: nowrap;
    }
  }
`;

const Empty = styled.div`
  padding: 28px 20px 32px;
  text-align: center;
  display: grid;
  justify-items: center;
  gap: 6px;
  font-size: 13px;
  color: var(--wp-text-subtle);

  .icon {
    width: 40px;
    height: 40px;
    border-radius: 12px;
    display: grid;
    place-items: center;
    background: var(--wp-primary-muted);
    color: var(--wp-primary);
    margin-bottom: 4px;
  }

  strong {
    color: var(--wp-text);
    font-size: 13.5px;
  }
`;

const dateFmt = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });

const FILTERS = [
  ['all', 'All'],
  ['open', 'In progress'],
  ['resolved', 'Resolved'],
];

/* --------------------------------------------------------------- requests */

function TicketItem({ ticket: t, open, onToggle }) {
  const steps = t.steps || [];
  const expandable = steps.length > 1;
  const pct = t.stepCount ? Math.round((t.doneCount / t.stepCount) * 100) : 0;
  const Head = expandable ? 'button' : 'div';

  return (
    <Ticket $open={open}>
      <Head
        className="head"
        {...(expandable ? { type: 'button', onClick: onToggle, 'aria-expanded': open } : {})}
      >
        <span className="subject">{t.subject}</span>
        <span className="right">
          {/* Multi-issue progress is shown by the bar below, so the tag just says where it stands. */}
          <StatusTag
            $color={t.isResolved ? 'var(--wp-success)' : t.stepCount > 1 ? 'var(--wp-primary)' : t.statusColor}
          >
            <span className="dot" aria-hidden />
            {t.isResolved ? 'Resolved' : t.stepCount > 1 ? 'In progress' : t.status}
          </StatusTag>
          {expandable && <ChevronDown size={15} className="chev" aria-hidden />}
        </span>
        <span className="meta">
          <span>{dateFmt.format(new Date(t.createdAt))}</span>
          {t.stepCount > 1 && (
            <>
              <span className="progress" aria-hidden>
                <span style={{ width: `${pct}%` }} />
              </span>
              <span>
                {t.doneCount} of {t.stepCount} resolved
              </span>
            </>
          )}
        </span>
      </Head>
      {expandable && open && (
        <ol className="steps" aria-label={`Issues in ${t.subject}`}>
          {steps.map((s, i) => (
            <li key={i} className="step">
              {s.done ? (
                <CheckCircle2 size={15} className="done-icon" aria-label="Resolved" />
              ) : (
                <Circle size={15} className="todo-icon" aria-label="Open" />
              )}
              <span className={`text${s.done ? ' done' : ''}`}>{s.title}</span>
              <span className="state">{s.done ? 'Resolved' : s.status}</span>
            </li>
          ))}
        </ol>
      )}
    </Ticket>
  );
}

/* ------------------------------------------------------------------ page */

export default function SupportPage() {
  const uid = useId();
  const { user } = useAuth();
  // Only accounts linked to a support project can send.
  const isLinked = !!user?.supportProjectId;
  const firstName = (user?.fullName || user?.firstName || '').trim().split(/\s+/)[0];
  const [tickets, setTickets] = useState([]);
  const [ticketsLoading, setTicketsLoading] = useState(true);
  const [filter, setFilter] = useState('all');
  const [openTicket, setOpenTicket] = useState(null);
  const [form, setForm] = useState(emptyForm);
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

  const counts = useMemo(() => {
    const resolved = tickets.filter((t) => t.isResolved).length;
    return { all: tickets.length, open: tickets.length - resolved, resolved };
  }, [tickets]);

  const visibleTickets = tickets.filter((t) =>
    filter === 'open' ? !t.isResolved : filter === 'resolved' ? t.isResolved : true
  );

  const setField = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  const updateStep = (key, patch) =>
    setForm((f) => ({
      ...f,
      steps: f.steps.map((s) =>
        s.key === key ? { ...s, ...(typeof patch === 'function' ? patch(s) : patch) } : s
      ),
    }));

  // The issue just added gets the cursor once it renders.
  const focusStepRef = useRef(null);
  const addStep = () =>
    setForm((f) => {
      if (f.steps.length >= SUPPORT_MAX_STEPS) return f;
      const step = newStep();
      focusStepRef.current = step.key;
      return { ...f, steps: [...f.steps, step] };
    });
  const stepFieldRef = (key) => (el) => {
    if (el && focusStepRef.current === key) {
      focusStepRef.current = null;
      el.focus();
    }
  };

  // A request always keeps at least one issue.
  const removeStep = (key) =>
    setForm((f) => (f.steps.length <= 1 ? f : { ...f, steps: f.steps.filter((s) => s.key !== key) }));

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

  const attachToStep = async (step, files) => {
    const usable = await prepareImages(files, step.images.length);
    if (usable.length) {
      updateStep(step.key, (s) => ({
        images: [...s.images, ...usable].slice(0, SUPPORT_MAX_IMAGES_PER_STEP),
      }));
    }
  };

  const filledSteps = form.steps.filter((s) => s.text.trim() || s.images.length).length;
  const multiple = form.steps.length > 1;
  const canSubmit = isLinked && !!form.subject.trim() && filledSteps > 0 && !submitting;

  const footerNote = !form.subject.trim()
    ? 'Give your request a title to continue.'
    : filledSteps === 0
      ? 'Describe the issue to continue.'
      : filledSteps > 1
        ? `Ready to send · ${filledSteps} issues, each tracked separately`
        : 'Ready to send';

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!canSubmit) return;
    setSubmitting(true);
    try {
      const res = await supportAPI.createTicket({
        subject: form.subject,
        steps: form.steps.map((s) => ({ text: s.text, images: s.images.map((img) => img.dataUrl) })),
      });
      const n = res.data.ticket.taskCount;
      toast.success(n > 1 ? `Request sent (${n} issues)` : 'Request sent');
      setForm(emptyForm());
      setFilter('all');
      loadTickets();
    } catch (err) {
      toast.error(err.message || 'Could not send your request');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Page>
      <Hero>
        <div>
          <h1>{firstName ? `Hi ${firstName}, how can we help?` : 'How can we help?'}</h1>
          <p>Send us a request and follow its progress here.</p>
        </div>
        {counts.all > 0 && (
          <div className="stats" aria-label="Your requests">
            <span className="stat">
              <strong>{counts.open}</strong> in progress
            </span>
            <span className="stat">
              <strong>{counts.resolved}</strong> resolved
            </span>
          </div>
        )}
      </Hero>

      <FormCard as="form" onSubmit={handleSubmit} aria-labelledby={`${uid}-title`}>
        <CardHead>
          <h2 id={`${uid}-title`}>New request</h2>
          <p>Takes about a minute. Our team picks it up from here.</p>
        </CardHead>

        {!isLinked && (
          <Notice role="status">
            <AlertTriangle size={15} style={{ flexShrink: 0, marginTop: 1 }} />
            Your account isn't linked to a project yet, so requests can't be sent. Please contact your
            administrator.
          </Notice>
        )}

        <Sections>
          <Section $done={!!form.subject.trim()}>
            <span className="num" aria-hidden>1</span>
            <div className="head">
              <label className="title" htmlFor={`${uid}-subject`}>
                What do you need?<span className="required" aria-hidden>*</span>
              </label>
              <span className="help">A short title, like an email subject.</span>
            </div>
            <div className="body">
              <Input
                id={`${uid}-subject`}
                value={form.subject}
                onChange={setField('subject')}
                maxLength={140}
                placeholder="e.g. Update the homepage banner"
                disabled={submitting}
                required
              />
              {form.subject.length > 100 && <Counter>{form.subject.length}/140</Counter>}
            </div>
          </Section>

          <Section $done={filledSteps > 0}>
            <span className="num" aria-hidden>2</span>
            <div className="head">
              <span className="title" id={`${uid}-issues`}>
                {multiple ? `Issues (${form.steps.length})` : 'Describe the issue'}
                <span className="required" aria-hidden>*</span>
              </span>
              <span className="help">
                What's wrong, where, and what you expected. Screenshots help a lot. Reporting more than one
                thing? Add each issue separately so we can track and resolve them individually.
              </span>
            </div>
            <div className="body">
              <StepList aria-labelledby={`${uid}-issues`}>
                {form.steps.map((step, i) => (
                  <Step key={step.key} $single={!multiple}>
                    {multiple && (
                      <div className="step-head">
                        <span className="badge">Issue {i + 1}</span>
                        <span className="spacer" />
                        <div className="actions">
                          <IconButton
                            type="button"
                            onClick={() => moveStep(i, -1)}
                            disabled={submitting || i === 0}
                            aria-label={`Move issue ${i + 1} up`}
                            title="Move up"
                          >
                            <ArrowUp size={14} />
                          </IconButton>
                          <IconButton
                            type="button"
                            onClick={() => moveStep(i, 1)}
                            disabled={submitting || i === form.steps.length - 1}
                            aria-label={`Move issue ${i + 1} down`}
                            title="Move down"
                          >
                            <ArrowDown size={14} />
                          </IconButton>
                          <IconButton
                            type="button"
                            className="danger"
                            onClick={() => removeStep(step.key)}
                            disabled={submitting}
                            aria-label={`Remove issue ${i + 1}`}
                            title="Remove issue"
                          >
                            <Trash2 size={14} />
                          </IconButton>
                        </div>
                      </div>
                    )}
                    <Textarea
                      ref={stepFieldRef(step.key)}
                      $min={multiple ? 72 : 120}
                      value={step.text}
                      onChange={(e) => updateStep(step.key, { text: e.target.value })}
                      maxLength={2000}
                      placeholder={
                        i === 0 ? "e.g. The contact form on the homepage doesn't send emails" : 'Describe the next issue…'
                      }
                      aria-label={multiple ? `Issue ${i + 1}` : 'Describe the issue'}
                      disabled={submitting}
                    />
                    <TaskImageAttachZone
                      compact
                      attachments={step.images}
                      onFilesSelected={(files) => attachToStep(step, files)}
                      onRemove={(id) =>
                        updateStep(step.key, (st) => ({ images: st.images.filter((img) => img.id !== id) }))
                      }
                      disabled={submitting}
                    />
                  </Step>
                ))}
              </StepList>
              <AddStep
                type="button"
                onClick={addStep}
                disabled={submitting || form.steps.length >= SUPPORT_MAX_STEPS}
              >
                <Plus size={15} />
                Add another issue
                <span className="count">
                  {form.steps.length}/{SUPPORT_MAX_STEPS}
                </span>
              </AddStep>
            </div>
          </Section>
        </Sections>

        <Footer>
          <span className={`note${canSubmit ? ' ready' : ''}`} aria-live="polite">
            {filledSteps > 1 && <ListChecks size={14} aria-hidden />}
            {footerNote}
          </span>
          <SendButton type="submit" disabled={!canSubmit}>
            <Send size={15} />
            {submitting ? 'Sending…' : 'Send request'}
          </SendButton>
        </Footer>
      </FormCard>

      <ListCard aria-labelledby={`${uid}-mine`}>
        <ListHead>
          <h2 id={`${uid}-mine`}>My requests</h2>
          {counts.all > 0 && (
            <Segments role="tablist" aria-label="Filter requests">
              {FILTERS.map(([key, label]) => (
                <Segment
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={filter === key}
                  $active={filter === key}
                  onClick={() => setFilter(key)}
                >
                  {label}
                  <span className="n">{counts[key]}</span>
                </Segment>
              ))}
            </Segments>
          )}
        </ListHead>

        {ticketsLoading ? (
          <div style={{ padding: '0 20px 20px' }}>
            <SupportTicketsSkeleton />
          </div>
        ) : visibleTickets.length === 0 ? (
          <Empty>
            <span className="icon">
              <Inbox size={18} />
            </span>
            {counts.all === 0 ? (
              <>
                <strong>No requests yet</strong>
                Your requests and their progress will show up here.
              </>
            ) : (
              <>
                <strong>Nothing here</strong>
                {filter === 'resolved' ? 'No resolved requests yet.' : 'Everything you asked for is done.'}
              </>
            )}
          </Empty>
        ) : (
          <TicketList>
            {visibleTickets.map((t) => (
              <TicketItem
                key={t.id}
                ticket={t}
                open={openTicket === t.id}
                onToggle={() => setOpenTicket((cur) => (cur === t.id ? null : t.id))}
              />
            ))}
          </TicketList>
        )}
      </ListCard>
    </Page>
  );
}
