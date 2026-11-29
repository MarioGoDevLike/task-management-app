import React, { useEffect, useMemo, useState, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import styled, { keyframes } from 'styled-components';
import { KpiStripSkeleton, MemberListSkeleton, FieldRowsSkeleton, ItemListSkeleton } from './AppLoader';
import { toast } from 'react-hot-toast';
import {
  Users,
  ShieldCheck,
  Crown,
  LifeBuoy,
  ClipboardList,
  Activity,
  Loader2,
  UserCog,
  Bell,
  Sliders,
  Database,
  Search,
  UserPlus,
  X,
  Edit,
  Trash2,
  AlertTriangle,
  LayoutGrid,
  ChevronUp,
  ChevronDown,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { adminAPI, teamsAPI, kanbanAPI, supportAPI, DEFAULT_KANBAN_COLUMNS, normalizeKanbanColumns } from '../services/api';

const PageWrapper = styled.div`
  min-height: 100%;
  background: transparent;
  padding: 16px 20px 32px;
  /* Size children against the space Settings actually gets (the app
     sidebar eats into the viewport), not the viewport itself. */
  container: settings / inline-size;

  @media (max-width: 768px) {
    padding: 12px;
  }
`;

const SettingsLayout = styled.div`
  display: grid;
  grid-template-columns: 232px minmax(0, 1fr);
  gap: 20px;
  align-items: start;
  max-width: 1400px;
  margin: 0 auto;

  @container settings (max-width: 860px) {
    grid-template-columns: minmax(0, 1fr);
    gap: 12px;
  }
`;

const SummaryGrid = styled.div`
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
  gap: 12px;
  margin-bottom: 16px;
`;

const Sidebar = styled.nav`
  position: sticky;
  top: 0;
  background: var(--wp-surface);
  backdrop-filter: var(--wp-glass-blur);
  -webkit-backdrop-filter: var(--wp-glass-blur);
  border: 1px solid var(--wp-border);
  border-radius: var(--wp-radius-lg);
  padding: 8px;
  min-width: 0;

  @container settings (max-width: 860px) {
    position: static;
  }
`;

const SidebarSearch = styled.div`
  padding: 0 0 8px;
  border-bottom: 1px solid var(--wp-border-subtle);
  margin-bottom: 8px;
`;

const SidebarSearchInput = styled.input`
  width: 100%;
  height: 32px;
  padding: 0 10px;
  border: 1px solid var(--wp-input-border);
  border-radius: var(--wp-radius);
  font-size: 13px;
  color: var(--wp-text);
  background: var(--wp-input-bg);

  &:focus {
    outline: none;
    border-color: var(--wp-primary);
    box-shadow: 0 0 0 3px var(--wp-focus-ring);
  }

  &::placeholder {
    color: var(--wp-input-placeholder);
  }
`;

const SidebarTabsList = styled.div`
  display: flex;
  flex-direction: column;
  gap: 1px;

  @container settings (max-width: 860px) {
    flex-direction: row;
    gap: 4px;
    overflow-x: auto;
    scrollbar-width: thin;
  }
`;

const SidebarTabButton = styled.button`
  position: relative;
  display: flex;
  align-items: center;
  gap: 10px;
  height: 34px;
  padding: 0 10px;
  border: none;
  border-radius: var(--wp-radius);
  background: ${({ active }) => (active ? 'var(--wp-primary-muted)' : 'transparent')};
  color: ${({ active }) => (active ? 'var(--wp-primary)' : 'var(--wp-text-muted)')};
  font-size: 13px;
  font-weight: ${({ active }) => (active ? '600' : '500')};
  text-align: left;
  white-space: nowrap;
  cursor: pointer;

  &:hover:not(:disabled) {
    background: ${({ active }) => (active ? 'var(--wp-primary-muted)' : 'var(--wp-hover)')};
    color: ${({ active }) => (active ? 'var(--wp-primary)' : 'var(--wp-text)')};
  }

  &:disabled {
    cursor: default;
    opacity: 0.6;
  }

  svg {
    flex-shrink: 0;
  }
`;

const ContentArea = styled.main`
  min-width: 0;
  background: transparent;
  container: settings-content / inline-size;
`;

const SearchResults = styled.div`
  display: ${({ visible }) => (visible ? 'flex' : 'none')};
  flex-direction: column;
  gap: 8px;
  background: var(--wp-surface-elevated);
  backdrop-filter: var(--wp-glass-blur);
  -webkit-backdrop-filter: var(--wp-glass-blur);
  animation: wp-drop-in 200ms var(--wp-ease-out) both;
  transform-origin: top center;
  border-radius: var(--wp-radius-lg);
  border: 1px solid var(--wp-border);
  padding: 12px;
  margin-top: 8px;
  box-shadow: 0 4px 12px rgba(15, 23, 42, 0.08);
  max-height: 300px;
  overflow-y: auto;
`;

const SearchResultItem = styled.button`
  display: flex;
  align-items: flex-start;
  gap: 12px;
  border: none;
  background: none;
  text-align: left;
  cursor: pointer;
  padding: 10px 12px;
  border-radius: var(--wp-radius-lg);
  transition: background 0.15s ease;

  &:hover {
    background: var(--wp-surface-2);
  }

  h4 {
    margin: 0 0 4px 0;
    font-size: 14px;
    font-weight: 700;
    color: var(--wp-text);
  }

  p {
    margin: 0;
    font-size: 12px;
    color: var(--wp-text-muted);
    line-height: 1.5;
  }
`;

const SearchResultEmpty = styled.div`
  font-size: 12px;
  color: var(--wp-text-subtle);
  padding: 6px 4px;
  font-weight: 600;
`;

const ComingSoonTag = styled.span`
  background: rgba(59, 130, 246, 0.18);
  color: var(--wp-primary);
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.6px;
  padding: 4px 8px;
  border-radius: 999px;
  text-transform: uppercase;
`;

const SummaryCard = styled.div`
  background: var(--wp-surface);
  backdrop-filter: var(--wp-glass-blur);
  -webkit-backdrop-filter: var(--wp-glass-blur);
  border-radius: var(--wp-radius-lg);
  padding: 14px 16px;
  border: 1px solid var(--wp-border);
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px 12px;
  min-width: 0;

  > p {
    flex-basis: 100%;
  }

  transition: transform var(--wp-dur) var(--wp-ease-spring), box-shadow var(--wp-dur) var(--wp-ease-out),
    border-color var(--wp-dur-fast) var(--wp-ease-out), background-color var(--wp-dur-fast) var(--wp-ease-out);

  &:hover {
    transform: translateY(-2px);
    box-shadow: var(--wp-shadow-md);
  }

  &:active {
    transform: translateY(0) scale(0.985);
  }
`;

const CardIcon = styled.div`
  width: 32px;
  height: 32px;
  border-radius: var(--wp-radius);
  background: var(--wp-surface-2);
  color: var(--wp-text-muted);
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
`;

const CardStat = styled.div`
  display: flex;
  flex-direction: column;
  gap: 2px;

  span:first-child {
    font-size: 12px;
    font-weight: 500;
    color: var(--wp-text-subtle);
  }

  span:last-child {
    font-size: 20px;
    font-weight: 600;
    color: var(--wp-text);
  }
`;

const UsersSection = styled.section`
  background: var(--wp-surface);
  backdrop-filter: var(--wp-glass-blur);
  -webkit-backdrop-filter: var(--wp-glass-blur);
  border-radius: var(--wp-radius-lg);
  border: 1px solid var(--wp-border);
  padding: 20px;
  display: flex;
  flex-direction: column;
  gap: 16px;
`;

const UsersHeader = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 16px;
  justify-content: space-between;

  > div:first-child {
    flex: 1 1 260px;
    min-width: 0;
  }

  h2 {
    margin: 0;
    font-size: 15px;
    font-weight: 600;
    color: var(--wp-text);
    display: flex;
    align-items: center;
    gap: 12px;
  }

  p {
    margin: 0;
    font-size: 14px;
    color: var(--wp-text-muted);
    max-width: 520px;
    line-height: 1.5;
  }
`;

const UsersList = styled.div`
  display: flex;
  flex-direction: column;
  gap: 16px;
`;

const UserRow = styled.div`
  display: grid;
  grid-template-columns: minmax(0, 2fr) minmax(0, 3fr) auto;
  gap: 20px;
  background: var(--wp-surface);
  border-radius: var(--wp-radius-lg);
  padding: 20px 24px;
  align-items: center;
  border: 1px solid var(--wp-border);
  transition: all 0.2s ease;
  box-shadow: var(--wp-shadow-sm);

  &:hover {
    border-color: var(--wp-border-strong);
    box-shadow: var(--wp-shadow-sm);
  }

  @container settings-content (max-width: 720px) {
    grid-template-columns: minmax(0, 1fr);
    gap: 14px;
    padding: 16px;
  }
`;

const UserIdentity = styled.div`
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
  overflow-wrap: anywhere;

  strong {
    font-size: 16px;
    font-weight: 600;
    color: var(--wp-text);
    line-height: 1.4;
  }

  span {
    font-size: 13px;
    color: var(--wp-text-muted);
    line-height: 1.4;
  }
`;

const RoleBadgeGroup = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
`;

const RoleBadge = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 12px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 600;
  background: ${({ bg }) => bg};
  color: ${({ color }) => color};
  text-transform: uppercase;
  letter-spacing: 0.3px;
`;

const RoleToggleGroup = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
`;

const RoleToggle = styled.button`
  border: 1.5px solid ${({ active }) => (active ? 'var(--wp-primary)' : 'var(--wp-primary-muted)')};
  background: ${({ active }) => (active ? 'var(--wp-primary)' : 'var(--wp-surface-2)')};
  color: ${({ active }) => (active ? 'var(--wp-on-primary)' : 'var(--wp-primary)')};
  font-weight: 600;
  font-size: 12px;
  padding: 8px 14px;
  border-radius: var(--wp-radius-lg);
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  transition: all 0.2s ease;

  &:hover {
    background: ${({ active }) => (active ? 'var(--wp-primary-hover)' : 'var(--wp-primary-muted)')};
  }

  &:disabled {
    opacity: 0.6;
    cursor: not-allowed;
  }
`;

const UpdateStatus = styled.div`
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  font-weight: 600;
  color: ${({ success }) => (success ? 'var(--wp-success)' : 'var(--wp-text-subtle)')};
`;

const UserSearchBar = styled.div`
  display: flex;
  align-items: center;
  gap: 12px;
  background: var(--wp-surface-2);
  border-radius: var(--wp-radius-lg);
  border: 1px solid var(--wp-border);
  padding: 10px 14px;
  flex: 1 1 220px;
  min-width: 0;
  max-width: 360px;

  input {
    flex: 1;
    min-width: 0;
    border: none;
    background: transparent;
    font-size: 13px;
    color: var(--wp-text);

    &::placeholder {
      color: var(--wp-text-subtle);
    }
  }
`;

const EmptyState = styled.div`
  padding: 48px;
  text-align: center;
  border-radius: var(--wp-radius-lg);
  border: 2px dashed var(--wp-primary-border);
  color: var(--wp-text-muted);
  font-size: 14px;
  background: var(--wp-surface-2);
`;

const FilterEmptyState = styled.div`
  padding: 28px;
  text-align: center;
  border-radius: var(--wp-radius-lg);
  border: 1px dashed var(--wp-primary-border);
  color: var(--wp-text-muted);
  font-size: 13px;
  background: var(--wp-surface-2);
  font-weight: 500;
`;

const RestrictedState = styled.div`
  padding: 64px 32px;
  background: var(--wp-surface);
  backdrop-filter: var(--wp-glass-blur);
  -webkit-backdrop-filter: var(--wp-glass-blur);
  border-radius: var(--wp-radius-lg);
  border: 1px solid var(--wp-border);
  box-shadow: 0 24px 48px rgba(15, 23, 42, 0.05);
  text-align: center;
  display: flex;
  flex-direction: column;
  gap: 16px;
  align-items: center;

  h2 {
    margin: 0;
    font-size: 22px;
    font-weight: 700;
    color: var(--wp-text);
  }

  p {
    margin: 0;
    font-size: 14px;
    color: var(--wp-text-muted);
    max-width: 460px;
    line-height: 1.6;
  }
`;

const PlaceholderCard = styled.div`
  background: var(--wp-surface);
  backdrop-filter: var(--wp-glass-blur);
  -webkit-backdrop-filter: var(--wp-glass-blur);
  border-radius: var(--wp-radius-lg);
  border: 1px dashed var(--wp-primary-border);
  padding: 48px 32px;
  display: flex;
  flex-direction: column;
  gap: 12px;
  align-items: center;
  text-align: center;
  color: var(--wp-text-muted);
  box-shadow: 0 12px 32px rgba(59, 130, 246, 0.08);

  h3 {
    margin: 0;
    font-size: 18px;
    font-weight: 700;
    color: var(--wp-primary);
  }

  p {
    margin: 0;
    font-size: 14px;
    color: var(--wp-text-muted);
    line-height: 1.6;
    max-width: 420px;
  }
`;

const spin = keyframes`
  to {
    transform: rotate(360deg);
  }
`;

const Spinner = styled(Loader2)`
  animation: ${spin} 0.8s linear infinite;
`;

const CreateUserButton = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 10px 18px;
  background: var(--wp-primary);
  color: var(--wp-on-primary);
  border: none;
  border-radius: var(--wp-radius-lg);
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.2s ease;
  box-shadow: 0 2px 8px rgba(59, 130, 246, 0.2);

  &:hover {
    box-shadow: 0 4px 12px rgba(59, 130, 246, 0.3);
  }

  &:disabled {
    opacity: 0.6;
    cursor: not-allowed;
    transform: none;
  }
`;

const ModalOverlay = styled.div`
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background: var(--wp-overlay);
  backdrop-filter: var(--wp-overlay-blur);
  -webkit-backdrop-filter: var(--wp-overlay-blur);
  animation: wp-fade-in 220ms var(--wp-ease-out) both;
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 1000;
  padding: 20px;
`;

const ModalContent = styled.div`
  background: var(--wp-surface-elevated);
  backdrop-filter: var(--wp-glass-blur);
  -webkit-backdrop-filter: var(--wp-glass-blur);
  animation: wp-pop-in 420ms var(--wp-ease-spring) both;
  border-radius: var(--wp-radius-lg);
  padding: 32px;
  max-width: 520px;
  width: 100%;
  max-height: 90vh;
  overflow-y: auto;
  box-shadow: var(--wp-shadow-xl);
`;

const ModalHeader = styled.div`
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 24px;

  h2 {
    font-size: 24px;
    font-weight: 700;
    color: var(--wp-text);
    margin: 0;
    letter-spacing: -0.4px;
  }
`;

const CloseButton = styled.button`
  background: none;
  border: none;
  color: var(--wp-text-muted);
  cursor: pointer;
  padding: 8px;
  border-radius: 8px;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: all 0.2s ease;

  &:hover {
    background: var(--wp-surface-2);
    color: var(--wp-text);
  }
`;

const Form = styled.form`
  display: flex;
  flex-direction: column;
  gap: 20px;
`;

const FormGroup = styled.div`
  display: flex;
  flex-direction: column;
  gap: 8px;

  label {
    font-weight: 600;
    color: var(--wp-text);
    font-size: 14px;
  }

  input,
  select {
    padding: 12px 16px;
    border: 1px solid var(--wp-primary-border);
    border-radius: var(--wp-radius-lg);
    font-size: 14px;
    transition: all 0.2s ease;
    background: var(--wp-input-bg);
    color: var(--wp-text);
    font-family: inherit;
    box-shadow: 0 1px 2px rgba(15, 23, 42, 0.06);

    &:focus {
      outline: none;
      border-color: var(--wp-primary);
      background: var(--wp-surface);
      box-shadow: 0 0 0 4px rgba(59, 130, 246, 0.14);
    }

    &::placeholder {
      color: var(--wp-text-subtle);
    }
  }

  select {
    cursor: pointer;
    appearance: none;
    padding-right: 40px;
    background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 12 12'%3E%3Cpath fill='none' stroke='%2364748b' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round' d='M3 4.5 6 7.5 9 4.5'/%3E%3C/svg%3E");
    background-repeat: no-repeat;
    background-position: right 14px center;

    &:hover {
      border-color: var(--wp-primary-border);
      box-shadow: 0 2px 6px rgba(30, 64, 175, 0.1);
    }
  }
`;

const FormRow = styled.div`
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 16px;

  @media (max-width: 600px) {
    grid-template-columns: 1fr;
  }
`;

const RoleCheckboxGroup = styled.div`
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 16px;
  background: var(--wp-surface-2);
  border-radius: var(--wp-radius-lg);
  border: 2px solid var(--wp-border);
`;

const RoleCheckbox = styled.label`
  display: flex;
  align-items: center;
  gap: 10px;
  cursor: pointer;
  padding: 8px;
  border-radius: 8px;
  transition: background 0.2s ease;

  &:hover {
    background: var(--wp-surface);
  }

  input[type='checkbox'] {
    width: 18px;
    height: 18px;
    cursor: pointer;
    accent-color: var(--wp-primary);
  }

  span {
    font-size: 14px;
    font-weight: 500;
    color: var(--wp-text);
  }

  small {
    display: block;
    font-size: 12px;
    color: var(--wp-text-muted);
    margin-top: 2px;
  }
`;

const ModalActions = styled.div`
  display: flex;
  gap: 12px;
  justify-content: flex-end;
  margin-top: 8px;
  padding-top: 20px;
  border-top: 2px solid var(--wp-surface-2);
`;

const ModalButton = styled.button`
  padding: 12px 24px;
  border-radius: var(--wp-radius-lg);
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.2s ease;
  border: none;

  &.primary {
    background: var(--wp-primary);
    color: var(--wp-on-primary);
    box-shadow: 0 2px 8px rgba(59, 130, 246, 0.2);

    &:hover:not(:disabled) {
      box-shadow: 0 4px 12px rgba(59, 130, 246, 0.3);
    }
  }

  &.secondary {
    background: var(--wp-surface-2);
    color: var(--wp-text);

    &:hover {
      background: var(--wp-border);
    }
  }

  &:disabled {
    opacity: 0.6;
    cursor: not-allowed;
    transform: none;
  }

  &.danger {
    background: var(--wp-error);
    color: var(--wp-on-primary);
    box-shadow: 0 2px 8px rgba(239, 68, 68, 0.2);

    &:hover:not(:disabled) {
      box-shadow: 0 4px 12px rgba(239, 68, 68, 0.3);
    }
  }
`;

const ConfirmModal = styled.div`
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background: var(--wp-overlay);
  backdrop-filter: var(--wp-overlay-blur);
  -webkit-backdrop-filter: var(--wp-overlay-blur);
  animation: wp-fade-in 220ms var(--wp-ease-out) both;
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 2000;
  padding: 20px;
`;

const ConfirmModalContent = styled.div`
  background: var(--wp-surface-elevated);
  backdrop-filter: var(--wp-glass-blur);
  -webkit-backdrop-filter: var(--wp-glass-blur);
  animation: wp-pop-in 420ms var(--wp-ease-spring) both;
  border-radius: var(--wp-radius-lg);
  padding: 32px;
  max-width: 480px;
  width: 100%;
  box-shadow: var(--wp-shadow-xl);
  position: relative;
  
  @keyframes slideIn {
    from {
      opacity: 0;
      transform: translateY(-20px) scale(0.95);
    }
    to {
      opacity: 1;
      transform: translateY(0) scale(1);
    }
  }
`;

const ConfirmModalHeader = styled.div`
  display: flex;
  align-items: center;
  gap: 16px;
  margin-bottom: 20px;
  
  .icon-wrapper {
    width: 56px;
    height: 56px;
    border-radius: var(--wp-radius-lg);
    background: var(--wp-error-bg);
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    
    svg {
      color: var(--wp-error);
      width: 28px;
      height: 28px;
    }
  }
  
  h3 {
    font-size: 22px;
    font-weight: 700;
    color: var(--wp-text);
    margin: 0;
    flex: 1;
  }
`;

const ConfirmModalBody = styled.div`
  margin-bottom: 24px;
  
  p {
    font-size: 15px;
    color: var(--wp-text-muted);
    line-height: 1.6;
    margin: 0 0 12px 0;
  }
  
  .item-name {
    background: var(--wp-surface-2);
    padding: 12px 16px;
    border-radius: var(--wp-radius-lg);
    border: 1px solid var(--wp-border);
    font-weight: 600;
    color: var(--wp-text);
    font-size: 14px;
    margin-top: 12px;
  }
`;

const ConfirmModalActions = styled.div`
  display: flex;
  gap: 12px;
  justify-content: flex-end;
`;

const rolePalette = {
  admin: { bg: 'rgba(37, 99, 235, 0.12)', color: 'var(--wp-primary-hover)', icon: <Crown size={14} /> },
  manager: { bg: 'rgba(16, 185, 129, 0.14)', color: 'var(--wp-success)', icon: <ClipboardList size={14} /> },
  member: { bg: 'rgba(99, 102, 241, 0.1)', color: '#4338ca', icon: <Users size={14} /> },
  client: { bg: 'rgba(245, 158, 11, 0.14)', color: 'var(--wp-warning)', icon: <LifeBuoy size={14} /> },
};

const roleOptions = [
  {
    value: 'admin',
    label: 'Administrator',
    description: 'Full access to system settings and data.'
  },
  {
    value: 'manager',
    label: 'Manager',
    description: 'Can coordinate teams and manage high-priority work.'
  },
  {
    value: 'member',
    label: 'Member',
    description: 'Standard workspace access for task collaborators.'
  },
  {
    value: 'client',
    label: 'Client',
    description: 'Can only open the Support page to send requests. Cannot be combined with other roles.'
  }
];

const SettingsPage = () => {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const [searchTerm, setSearchTerm] = useState('');
  const [activeTab, setActiveTab] = useState('roles');
  const [users, setUsers] = useState([]);
  const [isLoadingUsers, setIsLoadingUsers] = useState(false);
  const [updatingUserId, setUpdatingUserId] = useState(null);
  const [updatedRecently, setUpdatedRecently] = useState(null);
  const [userFilter, setUserFilter] = useState('');
  const [showCreateUserModal, setShowCreateUserModal] = useState(false);
  const [isCreatingUser, setIsCreatingUser] = useState(false);
  const [editingUser, setEditingUser] = useState(null);
  const [isDeletingUser, setIsDeletingUser] = useState(null);
  const [showDeleteUserModal, setShowDeleteUserModal] = useState(false);
  const [userToDelete, setUserToDelete] = useState(null);
  const [showDeleteTeamModal, setShowDeleteTeamModal] = useState(false);
  const [teamToDelete, setTeamToDelete] = useState(null);
  const [newUserForm, setNewUserForm] = useState({
    firstName: '',
    lastName: '',
    email: '',
    password: '',
    roles: ['member'],
    teams: [],
  });
  const [teams, setTeams] = useState([]);
  const [isLoadingTeams, setIsLoadingTeams] = useState(false);
  const [supportProjects, setSupportProjects] = useState(null);
  const newUserIsClient = newUserForm.roles.includes('client');

  // Client accounts need a support project; load the list the first time one is picked.
  useEffect(() => {
    if (!showCreateUserModal || !newUserIsClient || supportProjects) return;
    supportAPI
      .listProjects()
      .then((res) => setSupportProjects(res.data.projects || []))
      .catch(() => {
        setSupportProjects([]);
        toast.error('Could not load projects.');
      });
  }, [showCreateUserModal, newUserIsClient, supportProjects]);
  const [availablePermissions, setAvailablePermissions] = useState([]);
  const [showCreateTeamModal, setShowCreateTeamModal] = useState(false);
  const [editingTeam, setEditingTeam] = useState(null);
  const [newTeamForm, setNewTeamForm] = useState({
    name: '',
    description: '',
    color: 'var(--wp-primary)',
    icon: 'users',
    permissions: [],
  });
  const [kanbanDraft, setKanbanDraft] = useState(() => normalizeKanbanColumns(DEFAULT_KANBAN_COLUMNS));
  const [isLoadingKanban, setIsLoadingKanban] = useState(false);
  const [isSavingKanban, setIsSavingKanban] = useState(false);

  const canManageRoles = user?.roles?.includes('admin');
  const canManageKanban =
    user?.roles?.includes('admin') || user?.permissions?.includes('kanban.manage');

  const tabs = useMemo(() => {
    const base = [];
    if (canManageRoles) {
      base.push(
        {
          id: 'roles',
          label: 'Users & Roles',
          description: 'Manage users and assign roles to control workspace access.',
          icon: UserCog,
          keywords: ['users', 'roles', 'access', 'security', 'admin'],
        },
        {
          id: 'teams',
          label: 'Teams & Permissions',
          description: 'Create custom teams and configure granular permissions.',
          icon: ShieldCheck,
          keywords: ['teams', 'permissions', 'custom', 'groups', 'access control'],
        }
      );
    }
    if (canManageKanban) {
      base.push({
        id: 'kanban',
        label: 'Kanban board',
        description: 'Add, rename, reorder, and color task columns (e.g. Pending, In progress, Done).',
        icon: LayoutGrid,
        keywords: ['kanban', 'board', 'columns', 'workflow', 'status', 'pending', 'in progress'],
      });
    }
    base.push(
    {
      id: 'notifications',
      label: 'Notifications & Automations',
      description: 'Configure alerts, escalation paths, and automated workflows.',
      icon: Bell,
      keywords: ['notifications', 'alerts', 'automation', 'workflow', 'escalations'],
      comingSoon: true,
    },
    {
      id: 'integrations',
      label: 'Integrations & Data',
      description: 'Connect external tools and manage data sync policies.',
      icon: Database,
      keywords: ['integrations', 'api', 'data', 'sync', 'connectors'],
      comingSoon: true,
    },
    {
      id: 'workspace',
      label: 'Workspace Preferences',
      description: 'Branding, task templates, and collaboration defaults.',
      icon: Sliders,
      keywords: ['workspace', 'preferences', 'branding', 'templates', 'defaults'],
      comingSoon: true,
    },
    );
    return base;
  }, [canManageRoles, canManageKanban]);
  const activeTabDefinition = useMemo(
    () => tabs.find(tab => tab.id === activeTab) || tabs[0],
    [tabs, activeTab]
  );

  useEffect(() => {
    if (!tabs.length) return;
    const tabFromUrl = searchParams.get('tab');
    if (tabFromUrl && tabs.some((t) => t.id === tabFromUrl)) {
      if (activeTab !== tabFromUrl) setActiveTab(tabFromUrl);
      return;
    }
    if (!tabs.some((t) => t.id === activeTab)) {
      setActiveTab(tabs[0].id);
    }
  }, [tabs, activeTab, searchParams]);

  const normalizedSearchTerm = searchTerm.trim().toLowerCase();

  const searchMatches = useMemo(() => {
    if (!normalizedSearchTerm) return [];
    return tabs.filter(tab => {
      const haystack = [
        tab.label,
        tab.description,
        ...(tab.keywords || []),
      ]
        .filter(Boolean)
        .map(value => value.toLowerCase());
      return haystack.some(value => value.includes(normalizedSearchTerm));
    });
  }, [normalizedSearchTerm, tabs]);

  const highlightTab = useCallback(
    (tabId) => normalizedSearchTerm.length > 0 && searchMatches.some(match => match.id === tabId),
    [normalizedSearchTerm, searchMatches]
  );

  useEffect(() => {
    const fetchData = async () => {
      if (activeTab === 'roles') {
        if (!canManageRoles) return;
        setIsLoadingUsers(true);
        try {
          const response = await adminAPI.listUsers();
          setUsers(response.data.users || []);
        } catch (error) {
          console.error('Failed to load users:', error);
          toast.error(error.response?.data?.message || 'Unable to load users.');
        } finally {
          setIsLoadingUsers(false);
        }
      } else if (activeTab === 'teams') {
        if (!canManageRoles) return;
        setIsLoadingTeams(true);
        try {
          const [teamsResponse, permissionsResponse] = await Promise.all([
            teamsAPI.listTeams(),
            teamsAPI.getAvailablePermissions(),
          ]);
          setTeams(teamsResponse.data.teams || []);
          setAvailablePermissions(permissionsResponse.data.permissions || []);
        } catch (error) {
          console.error('Failed to load teams:', error);
          toast.error(error.response?.data?.message || 'Unable to load teams.');
        } finally {
          setIsLoadingTeams(false);
        }
      } else if (activeTab === 'kanban') {
        if (!canManageKanban) return;
        setIsLoadingKanban(true);
        try {
          const res = await kanbanAPI.getKanbanColumns();
          setKanbanDraft(normalizeKanbanColumns(res.data.columns || DEFAULT_KANBAN_COLUMNS));
        } catch (error) {
          console.error('Failed to load kanban:', error);
          toast.error(error.response?.data?.message || 'Unable to load Kanban columns.');
        } finally {
          setIsLoadingKanban(false);
        }
      }
    };

    fetchData();
  }, [canManageRoles, canManageKanban, activeTab]);

  const roleStats = useMemo(() => ({
    total: users.length,
    admins: users.filter(u => u.roles?.includes('admin')).length,
    managers: users.filter(u => u.roles?.includes('manager')).length,
  }), [users]);

  const filteredUsers = useMemo(() => {
    if (!userFilter.trim()) return users;
    const term = userFilter.trim().toLowerCase();
    return users.filter(account => {
      const values = [
        account.fullName,
        `${account.firstName || ''} ${account.lastName || ''}`,
        account.firstName,
        account.lastName,
        account.email,
        ...(account.roles || []),
      ];
      return values
        .filter(Boolean)
        .some(value => value.toLowerCase().includes(term));
    });
  }, [users, userFilter]);

  const handleToggleRole = async (targetUser, role) => {
    if (updatingUserId) return;

    const hasRole = targetUser.roles?.includes(role);
    const nextRoles = hasRole
      ? targetUser.roles.filter(r => r !== role)
      : [...(targetUser.roles || []), role];

    if (!nextRoles.length) {
      toast.error('Each user must have at least one role.');
      return;
    }

    const previousUsers = [...users];

    setUsers(prev =>
      prev.map(u =>
        u._id === targetUser._id ? { ...u, roles: nextRoles } : u
      )
    );
    setUpdatingUserId(targetUser._id);

    try {
      const response = await adminAPI.updateUserRoles(targetUser._id, nextRoles);
      const updatedUser = response.data.user;
      setUsers(prev =>
        prev.map(u =>
          u._id === updatedUser._id ? updatedUser : u
        )
      );
      setUpdatedRecently(targetUser._id);
      setTimeout(() => setUpdatedRecently(null), 2000);
      toast.success(`Updated roles for ${updatedUser.fullName || updatedUser.email}`);
    } catch (error) {
      console.error('Role update failed:', error);
      const message = error.response?.data?.message || 'Unable to update roles.';
      toast.error(message);
      setUsers(previousUsers);
    } finally {
      setUpdatingUserId(null);
    }
  };

  const handleSearchResultSelect = (tabId) => {
    setActiveTab(tabId);
    setSearchParams({ tab: tabId });
    setSearchTerm('');
    if (tabId === 'roles') {
      setUserFilter('');
    }
  };

  const handleSearchKeyDown = (event) => {
    if (event.key === 'Enter' && searchMatches.length) {
      event.preventDefault();
      handleSearchResultSelect(searchMatches[0].id);
    }
  };

  const handleTabSelection = (tabId) => {
    setActiveTab(tabId);
    setSearchParams({ tab: tabId });
    setSearchTerm('');
    if (tabId === 'roles') {
      setUserFilter('');
    }
  };

  const handleCreateUser = async (e) => {
    e.preventDefault();
    if (!newUserForm.firstName.trim() || !newUserForm.lastName.trim() || !newUserForm.email.trim()) {
      toast.error('Please fill in all required fields.');
      return;
    }

    // Password is required only for new users
    if (!editingUser && (!newUserForm.password.trim() || newUserForm.password.length < 6)) {
      toast.error('Password must be at least 6 characters long.');
      return;
    }

    // If editing and password is provided, validate it
    if (editingUser && newUserForm.password.trim() && newUserForm.password.length < 6) {
      toast.error('Password must be at least 6 characters long.');
      return;
    }

    if (newUserForm.roles.length === 0) {
      toast.error('Please select at least one role.');
      return;
    }

    if (newUserIsClient && !newUserForm.supportProjectId) {
      toast.error('Choose the project this client\'s support tickets go to.');
      return;
    }

    setIsCreatingUser(true);
    try {
      if (editingUser) {
        // Update existing user
        const updateData = {
          firstName: newUserForm.firstName.trim(),
          lastName: newUserForm.lastName.trim(),
          email: newUserForm.email.trim().toLowerCase(),
          roles: newUserForm.roles,
          teams: newUserForm.teams,
          ...(newUserIsClient ? { supportProjectId: newUserForm.supportProjectId } : {}),
        };
        
        // Only include password if it's been changed
        if (newUserForm.password.trim()) {
          updateData.password = newUserForm.password;
        }

        const response = await adminAPI.updateUser(editingUser._id, updateData);
        const updatedUser = response.data.user;
        setUsers(prev => prev.map(u => u._id === updatedUser._id ? updatedUser : u));
        toast.success(`User ${updatedUser.fullName || updatedUser.email} updated successfully!`);
      } else {
        // Create new user
        const response = await adminAPI.createUser({
          firstName: newUserForm.firstName.trim(),
          lastName: newUserForm.lastName.trim(),
          email: newUserForm.email.trim().toLowerCase(),
          password: newUserForm.password,
          roles: newUserForm.roles,
          teams: newUserForm.teams,
          ...(newUserIsClient ? { supportProjectId: newUserForm.supportProjectId } : {}),
        });

        const newUser = response.data.user;
        setUsers(prev => [...prev, newUser]);
        toast.success(`User ${newUser.fullName || newUser.email} created successfully!`);
      }
      
      setShowCreateUserModal(false);
      setEditingUser(null);
      setNewUserForm({
        firstName: '',
        lastName: '',
        email: '',
        password: '',
        roles: ['member'],
        teams: [],
      });
    } catch (error) {
      console.error('User operation failed:', error);
      const message = error.response?.data?.message || `Unable to ${editingUser ? 'update' : 'create'} user.`;
      toast.error(message);
    } finally {
      setIsCreatingUser(false);
    }
  };

  const handleEditUser = async (user) => {
    // Load teams if not already loaded
    if (teams.length === 0) {
      try {
        const response = await teamsAPI.listTeams();
        setTeams(response.data.teams || []);
      } catch (error) {
        console.error('Failed to load teams:', error);
      }
    }
    
    setEditingUser(user);
    setNewUserForm({
      firstName: user.firstName || '',
      lastName: user.lastName || '',
      email: user.email || '',
      password: '', // Don't pre-fill password
      roles: user.roles || ['member'],
      teams: user.teams ? user.teams.map(t => t._id || t) : [],
      supportProjectId: user.supportProjectId || '',
    });
    setShowCreateUserModal(true);
  };

  const handleDeleteUser = (userId) => {
    const user = users.find(u => u._id === userId);
    if (!user) return;
    setUserToDelete(user);
    setShowDeleteUserModal(true);
  };

  const confirmDeleteUser = async () => {
    if (!userToDelete) return;

    const displayName = userToDelete.fullName || [userToDelete.firstName, userToDelete.lastName].filter(Boolean).join(' ').trim() || userToDelete.email;
    
    setIsDeletingUser(userToDelete._id);
    try {
      await adminAPI.deleteUser(userToDelete._id);
      setUsers(prev => prev.filter(u => u._id !== userToDelete._id));
      setShowDeleteUserModal(false);
      setUserToDelete(null);
      toast.success(`User "${displayName}" deleted successfully!`);
    } catch (error) {
      console.error('Delete user failed:', error);
      const message = error.response?.data?.message || 'Unable to delete user.';
      toast.error(message);
    } finally {
      setIsDeletingUser(null);
    }
  };

  const cancelDeleteUser = () => {
    if (isDeletingUser) return;
    setShowDeleteUserModal(false);
    setUserToDelete(null);
  };

  const handleRoleToggle = (role) => {
    setNewUserForm(prev => {
      const hasRole = prev.roles.includes(role);
      if (hasRole && prev.roles.length === 1) {
        toast.error('At least one role must be selected.');
        return prev;
      }
      // Client is exclusive: picking it clears staff roles, and vice versa.
      let roles;
      if (hasRole) roles = prev.roles.filter(r => r !== role);
      else if (role === 'client') roles = ['client'];
      else roles = [...prev.roles.filter(r => r !== 'client'), role];
      return { ...prev, roles };
    });
  };

  const handleCreateTeam = async (e) => {
    e.preventDefault();
    if (!newTeamForm.name.trim()) {
      toast.error('Team name is required.');
      return;
    }

    setIsCreatingUser(true);
    try {
      const response = editingTeam
        ? await teamsAPI.updateTeam(editingTeam._id, newTeamForm)
        : await teamsAPI.createTeam(newTeamForm);

      const team = response.data.team;
      if (editingTeam) {
        setTeams(prev => prev.map(t => t._id === team._id ? team : t));
        toast.success(`Team "${team.name}" updated successfully!`);
      } else {
        setTeams(prev => [...prev, team]);
        toast.success(`Team "${team.name}" created successfully!`);
      }
      setShowCreateTeamModal(false);
      setEditingTeam(null);
      setNewTeamForm({
        name: '',
        description: '',
        color: 'var(--wp-primary)',
        icon: 'users',
        permissions: [],
      });
    } catch (error) {
      console.error('Team operation failed:', error);
      const message = error.response?.data?.message || 'Unable to save team.';
      toast.error(message);
    } finally {
      setIsCreatingUser(false);
    }
  };

  const handleDeleteTeam = (teamId) => {
    const team = teams.find(t => t._id === teamId);
    if (!team) return;
    setTeamToDelete(team);
    setShowDeleteTeamModal(true);
  };

  const confirmDeleteTeam = async () => {
    if (!teamToDelete) return;

    try {
      await teamsAPI.deleteTeam(teamToDelete._id);
      setTeams(prev => prev.filter(t => t._id !== teamToDelete._id));
      setShowDeleteTeamModal(false);
      setTeamToDelete(null);
      toast.success('Team deleted successfully!');
    } catch (error) {
      console.error('Team deletion failed:', error);
      const message = error.response?.data?.message || 'Unable to delete team.';
      toast.error(message);
    }
  };

  const cancelDeleteTeam = () => {
    setShowDeleteTeamModal(false);
    setTeamToDelete(null);
  };

  const handleEditTeam = (team) => {
    setEditingTeam(team);
    setNewTeamForm({
      name: team.name,
      description: team.description || '',
      color: team.color || 'var(--wp-primary)',
      icon: team.icon || 'users',
      permissions: team.permissions || [],
    });
    setShowCreateTeamModal(true);
  };

  const handlePermissionToggle = (permission) => {
    setNewTeamForm(prev => ({
      ...prev,
      permissions: prev.permissions.includes(permission)
        ? prev.permissions.filter(p => p !== permission)
        : [...prev.permissions, permission],
    }));
  };

  const canAccessSettings = canManageRoles || canManageKanban;

  if (!canAccessSettings) {
    return (
      <PageWrapper>
        <RestrictedState>
          <ShieldCheck size={42} color="var(--wp-primary)" />
          <h2>Restricted Access</h2>
          <p>
            You need administrator access or the Kanban management permission to open Settings. Contact an administrator
            if you believe this is an error.
          </p>
        </RestrictedState>
      </PageWrapper>
    );
  }

  const PlaceholderIcon = activeTabDefinition?.icon || ShieldCheck;

  return (
    <PageWrapper>
      <SettingsLayout>
        <Sidebar>
          <SidebarSearch>
            <div style={{ position: 'relative' }}>
              <Search size={14} color="var(--wp-text-subtle)" style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }} />
              <SidebarSearchInput
                value={searchTerm}
                placeholder="Search settings..."
                onChange={(event) => setSearchTerm(event.target.value)}
                onKeyDown={handleSearchKeyDown}
                style={{ paddingLeft: '30px' }}
              />
              {searchTerm && (
                <button
                  onClick={() => setSearchTerm('')}
                  style={{
                    position: 'absolute',
                    right: '10px',
                    top: '50%',
                    transform: 'translateY(-50%)',
                    border: 'none',
                    background: 'none',
                    color: 'var(--wp-text-subtle)',
                    cursor: 'pointer',
                    fontSize: '12px',
                    fontWeight: 600,
                    padding: '4px 8px',
                  }}
                >
                  Clear
                </button>
              )}
            </div>
            <SearchResults visible={Boolean(searchTerm)}>
              {searchMatches.length ? (
                searchMatches.map(match => {
                  const Icon = match.icon;
                  return (
                    <SearchResultItem
                      key={match.id}
                      type="button"
                      onClick={() => handleSearchResultSelect(match.id)}
                    >
                      <Icon size={16} color="var(--wp-primary)" style={{ marginTop: 2 }} />
                      <div>
                        <h4>{match.label}</h4>
                        <p>{match.description}</p>
                      </div>
                    </SearchResultItem>
                  );
                })
              ) : searchTerm ? (
                <div style={{ padding: '12px', color: 'var(--wp-text-muted)', fontSize: '13px', textAlign: 'center' }}>
                  No settings matched "{searchTerm}"
                </div>
              ) : null}
            </SearchResults>
          </SidebarSearch>

          <SidebarTabsList>
            {tabs.map(tab => {
              const Icon = tab.icon;
              return (
                <SidebarTabButton
                  key={tab.id}
                  type="button"
                  active={activeTab === tab.id}
                  onClick={() => handleTabSelection(tab.id)}
                  disabled={tab.comingSoon}
                >
                  <Icon size={16} />
                  <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis' }}>{tab.label}</span>
                  {tab.comingSoon && (
                    <span style={{ fontSize: '10px', fontWeight: 600, color: 'var(--wp-text-subtle)', textTransform: 'uppercase' }}>
                      Soon
                    </span>
                  )}
                </SidebarTabButton>
              );
            })}
          </SidebarTabsList>
        </Sidebar>

        <ContentArea>
          {activeTab === 'roles' ? (
          <>
            <div style={{ marginBottom: '16px' }}>
              <h2 style={{ fontSize: '17px', fontWeight: 600, color: 'var(--wp-text)', margin: '0 0 4px 0' }}>
                Users & Roles
              </h2>
              <p style={{ fontSize: '13px', color: 'var(--wp-text-muted)', margin: 0 }}>
                Manage users and assign roles to control workspace access
              </p>
            </div>
            {isLoadingUsers ? (
              <KpiStripSkeleton count={3} min="200px" iconSize="32px" />
            ) : (
            <SummaryGrid>
              <SummaryCard>
                <CardIcon bg="rgba(37, 99, 235, 0.12)" color="var(--wp-primary-hover)">
                  <ShieldCheck size={20} />
                </CardIcon>
                <CardStat>
                  <span>Total Members</span>
                  <span>{roleStats.total}</span>
                </CardStat>
                <p style={{ margin: 0, fontSize: 13, color: 'var(--wp-text-muted)', lineHeight: 1.5 }}>
                  Active collaborators with access to your task workspace.
                </p>
              </SummaryCard>
              <SummaryCard>
                <CardIcon bg="rgba(59, 130, 246, 0.12)" color="var(--wp-primary)">
                  <Crown size={20} />
                </CardIcon>
                <CardStat>
                  <span>Administrators</span>
                  <span>{roleStats.admins}</span>
                </CardStat>
                <p style={{ margin: 0, fontSize: 13, color: 'var(--wp-text-muted)', lineHeight: 1.5 }}>
                  System-level guardians with full control over policies and data.
                </p>
              </SummaryCard>
              <SummaryCard>
                <CardIcon bg="rgba(16, 185, 129, 0.14)" color="var(--wp-success)">
                  <ClipboardList size={20} />
                </CardIcon>
                <CardStat>
                  <span>Managers</span>
                  <span>{roleStats.managers}</span>
                </CardStat>
                <p style={{ margin: 0, fontSize: 13, color: 'var(--wp-text-muted)', lineHeight: 1.5 }}>
                  Team coordinators who fast-track work and approvals.
                </p>
              </SummaryCard>
            </SummaryGrid>
            )}

            <UsersSection>
              <UsersHeader>
                <div>
                  <h2>
                    <UserCog size={20} />
                    User Directory
                  </h2>
                  <p>Assign or adjust workspace roles for every collaborator in a single view.</p>
                </div>
                <div style={{ display: 'flex', gap: '12px', alignItems: 'center', flexWrap: 'wrap', justifyContent: 'flex-end', flex: '1 1 320px', minWidth: 0 }}>
                  <UserSearchBar>
                    <Search size={16} color="var(--wp-primary)" />
                    <input
                      value={userFilter}
                      onChange={(event) => setUserFilter(event.target.value)}
                      placeholder="Search by name, email, or role…"
                    />
                  </UserSearchBar>
                  <CreateUserButton onClick={async () => {
                    // Load teams if not already loaded
                    if (teams.length === 0) {
                      try {
                        const response = await teamsAPI.listTeams();
                        setTeams(response.data.teams || []);
                      } catch (error) {
                        console.error('Failed to load teams:', error);
                      }
                    }
                    setShowCreateUserModal(true);
                  }}>
                    <UserPlus size={16} />
                    Add User
                  </CreateUserButton>
                </div>
              </UsersHeader>

              {isLoadingUsers ? (
                <MemberListSkeleton rows={5} label="Loading members" />
              ) : users.length === 0 ? (
                <EmptyState>No members found yet. Invite teammates to collaborate on tasks.</EmptyState>
              ) : (
                <>
                  <UsersList>
                    {filteredUsers.map(account => {
                      const displayName =
                        account.fullName ||
                        [account.firstName, account.lastName].filter(Boolean).join(' ').trim();

                      return (
                        <UserRow key={account._id}>
                          <UserIdentity>
                            <strong>{displayName || account.email}</strong>
                            <span>{account.email}</span>
                          </UserIdentity>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                            <RoleBadgeGroup>
                              {(account.roles || ['member']).map(role => {
                                const palette = rolePalette[role] || rolePalette.member;
                                return (
                                  <RoleBadge key={role} bg={palette.bg} color={palette.color}>
                                    {palette.icon}
                                    {role}
                                  </RoleBadge>
                                );
                              })}
                              {account.teams && account.teams.length > 0 && account.teams.map(team => (
                                <RoleBadge
                                  key={team._id || team}
                                  bg={team.color ? `${team.color}20` : 'rgba(59, 130, 246, 0.1)'}
                                  color={team.color || '#2563eb'}
                                >
                                  {typeof team === 'object' ? team.name : 'Team'}
                                </RoleBadge>
                              ))}
                            </RoleBadgeGroup>
                            {updatingUserId === account._id && (
                              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', color: 'var(--wp-text-muted)' }}>
                                <Spinner size={12} />
                                <span>Updating...</span>
                              </div>
                            )}
                            {updatedRecently === account._id && (
                              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', color: 'var(--wp-success)' }}>
                                <Activity size={12} />
                                <span>Updated successfully</span>
                              </div>
                            )}
                          </div>
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center', justifyContent: 'flex-end' }}>
                            <button
                              type="button"
                              onClick={() => handleEditUser(account)}
                              disabled={isDeletingUser === account._id || updatingUserId === account._id}
                              style={{
                                padding: '10px 16px',
                                border: '1.5px solid var(--wp-border)',
                                borderRadius: '8px',
                                background: 'var(--wp-surface-2)',
                                color: 'var(--wp-text-muted)',
                                cursor: isDeletingUser === account._id || updatingUserId === account._id ? 'not-allowed' : 'pointer',
                                display: 'flex',
                                alignItems: 'center',
                                gap: '8px',
                                fontSize: '13px',
                                fontWeight: 600,
                                transition: 'all 0.15s ease',
                                opacity: isDeletingUser === account._id || updatingUserId === account._id ? 0.5 : 1,
                              }}
                              onMouseEnter={(e) => {
                                if (isDeletingUser !== account._id && updatingUserId !== account._id) {
                                  e.currentTarget.style.borderColor = 'var(--wp-primary)';
                                  e.currentTarget.style.color = 'var(--wp-primary)';
                                  e.currentTarget.style.background = 'var(--wp-primary-muted)';
                                }
                              }}
                              onMouseLeave={(e) => {
                                if (isDeletingUser !== account._id && updatingUserId !== account._id) {
                                  e.currentTarget.style.borderColor = 'var(--wp-border)';
                                  e.currentTarget.style.color = 'var(--wp-text-muted)';
                                  e.currentTarget.style.background = 'var(--wp-surface-2)';
                                }
                              }}
                            >
                              <Edit size={16} />
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteUser(account._id)}
                              disabled={isDeletingUser === account._id || updatingUserId === account._id}
                              style={{
                                padding: '10px 16px',
                                border: '1.5px solid var(--wp-error-bg)',
                                borderRadius: '8px',
                                background: isDeletingUser === account._id ? 'var(--wp-error-border)' : 'var(--wp-surface-2)',
                                color: isDeletingUser === account._id ? 'var(--wp-error)' : 'var(--wp-error)',
                                cursor: isDeletingUser === account._id || updatingUserId === account._id ? 'not-allowed' : 'pointer',
                                display: 'flex',
                                alignItems: 'center',
                                gap: '8px',
                                fontSize: '13px',
                                fontWeight: 600,
                                transition: 'all 0.15s ease',
                                opacity: isDeletingUser === account._id || updatingUserId === account._id ? 0.6 : 1,
                              }}
                              onMouseEnter={(e) => {
                                if (isDeletingUser !== account._id && updatingUserId !== account._id) {
                                  e.currentTarget.style.borderColor = 'var(--wp-error-border)';
                                  e.currentTarget.style.background = 'var(--wp-error-bg)';
                                }
                              }}
                              onMouseLeave={(e) => {
                                if (isDeletingUser !== account._id && updatingUserId !== account._id) {
                                  e.currentTarget.style.borderColor = 'var(--wp-error-border)';
                                  e.currentTarget.style.background = 'var(--wp-surface-2)';
                                }
                              }}
                            >
                              {isDeletingUser === account._id ? (
                                <>
                                  <Spinner size={16} />
                                  Deleting...
                                </>
                              ) : (
                                <>
                                  <Trash2 size={16} />
                                  Delete
                                </>
                              )}
                            </button>
                          </div>
                        </UserRow>
                      );
                    })}
                  </UsersList>

                  {filteredUsers.length === 0 && users.length > 0 && (
                    <FilterEmptyState>
                      No team members matched “{userFilter}”.
                    </FilterEmptyState>
                  )}
                </>
              )}
            </UsersSection>
          </>
        ) : activeTab === 'teams' ? (
          <>
            <div style={{ marginBottom: '16px' }}>
              <h2 style={{ fontSize: '17px', fontWeight: 600, color: 'var(--wp-text)', margin: '0 0 4px 0' }}>
                Teams & Permissions
              </h2>
              <p style={{ fontSize: '13px', color: 'var(--wp-text-muted)', margin: 0 }}>
                Create custom teams and configure granular permissions for each team
              </p>
            </div>
            <UsersSection>
              <UsersHeader>
                <div>
                  <h2>
                    <ShieldCheck size={20} />
                    Teams Directory
                  </h2>
                  <p>Manage your teams and their permissions</p>
                </div>
              <CreateUserButton onClick={() => {
                setEditingTeam(null);
                setNewTeamForm({
                  name: '',
                  description: '',
                  color: 'var(--wp-primary)',
                  icon: 'users',
                  permissions: [],
                });
                setShowCreateTeamModal(true);
              }}>
                <UserPlus size={16} />
                Create Team
              </CreateUserButton>
              </UsersHeader>

            {isLoadingTeams ? (
              <MemberListSkeleton rows={4} label="Loading teams" />
            ) : teams.length === 0 ? (
              <EmptyState>No teams found. Create your first team to get started.</EmptyState>
            ) : (
              <UsersList>
                {teams.map(team => (
                  <UserRow key={team._id}>
                    <UserIdentity>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                        <div
                          style={{
                            width: '40px',
                            height: '40px',
                            borderRadius: '12px',
                            background: team.color || 'var(--wp-primary)',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            color: 'white',
                            fontWeight: 700,
                            fontSize: '16px',
                          }}
                        >
                          {team.name.charAt(0).toUpperCase()}
                        </div>
                        <div>
                          <strong>{team.name}</strong>
                          {team.isSystem && (
                            <span style={{ fontSize: '11px', color: 'var(--wp-text-muted)', marginLeft: '8px', fontWeight: 600 }}>
                              SYSTEM
                            </span>
                          )}
                          {team.description && (
                            <div style={{ fontSize: '13px', color: 'var(--wp-text-muted)', marginTop: '4px' }}>
                              {team.description}
                            </div>
                          )}
                        </div>
                      </div>
                    </UserIdentity>
                    <RoleBadgeGroup>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', width: '100%' }}>
                        <div style={{ fontSize: '12px', fontWeight: 600, color: 'var(--wp-text-muted)', marginBottom: '4px' }}>
                          Permissions ({team.permissions?.length || 0})
                        </div>
                        {team.permissions && team.permissions.length > 0 ? (
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                            {team.permissions.slice(0, 5).map(perm => (
                              <RoleBadge key={perm} bg="rgba(59, 130, 246, 0.1)" color="var(--wp-primary)" style={{ fontSize: '11px' }}>
                                {perm.replace('.', ' ')}
                              </RoleBadge>
                            ))}
                            {team.permissions.length > 5 && (
                              <RoleBadge bg="rgba(100, 116, 139, 0.1)" color="var(--wp-text-muted)" style={{ fontSize: '11px' }}>
                                +{team.permissions.length - 5} more
                              </RoleBadge>
                            )}
                          </div>
                        ) : (
                          <span style={{ fontSize: '12px', color: 'var(--wp-text-subtle)' }}>No permissions assigned</span>
                        )}
                      </div>
                    </RoleBadgeGroup>
                    <RoleToggleGroup>
                      <RoleToggle
                        type="button"
                        active={false}
                        onClick={() => handleEditTeam(team)}
                        style={{ background: 'var(--wp-primary-muted)', borderColor: 'var(--wp-primary-border)', color: 'var(--wp-primary)' }}
                      >
                        ✏️ Edit
                      </RoleToggle>
                      {!team.isSystem && (
                        <RoleToggle
                          type="button"
                          active={false}
                          onClick={() => handleDeleteTeam(team._id)}
                          style={{ background: 'var(--wp-error-bg)', borderColor: 'var(--wp-error-border)', color: 'var(--wp-error)' }}
                        >
                          🗑️ Delete
                        </RoleToggle>
                      )}
                    </RoleToggleGroup>
                    <UpdateStatus success={false}>
                      <ShieldCheck size={14} />
                      {team.isSystem ? 'System' : 'Custom'}
                    </UpdateStatus>
                  </UserRow>
                ))}
              </UsersList>
            )}
            </UsersSection>
          </>
        ) : activeTab === 'kanban' ? (
          <>
            <div style={{ marginBottom: '16px' }}>
              <h2 style={{ fontSize: '17px', fontWeight: 600, color: 'var(--wp-text)', margin: '0 0 4px 0' }}>
                Kanban board
              </h2>
              <p style={{ fontSize: '13px', color: 'var(--wp-text-muted)', margin: 0 }}>
                Add or rename columns (e.g. Backlog, Review, Done). They appear left-to-right on the Tasks board. Mark exactly one column as <strong>Done column</strong> (completion + stats).
              </p>
            </div>
            {isLoadingKanban ? (
              <FieldRowsSkeleton rows={3} label="Loading board columns" />
            ) : (
              <UsersSection>
                <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 16 }}>
                  <CreateUserButton
                    type="button"
                    onClick={async () => {
                      setIsSavingKanban(true);
                      try {
                        const res = await kanbanAPI.saveKanbanColumns({ columns: kanbanDraft });
                        setKanbanDraft(normalizeKanbanColumns(res.data.columns));
                        toast.success('Kanban columns saved.');
                      } catch (e) {
                        toast.error(e.response?.data?.message || 'Failed to save.');
                      } finally {
                        setIsSavingKanban(false);
                      }
                    }}
                    disabled={isSavingKanban}
                  >
                    {isSavingKanban ? <Spinner size={16} /> : null}
                    Save columns
                  </CreateUserButton>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {kanbanDraft.map((col, index) => (
                    <UserRow key={col.id} style={{ alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 4, minWidth: 200, flex: 1 }}>
                        <label style={{ fontSize: 12, fontWeight: 600, color: 'var(--wp-text-muted)' }}>Label</label>
                        <input
                          type="text"
                          value={col.label}
                          onChange={(e) => {
                            const v = e.target.value;
                            setKanbanDraft((prev) =>
                              prev.map((c, i) => (i === index ? { ...c, label: v } : c))
                            );
                          }}
                          style={{
                            padding: '10px 12px',
                            borderRadius: 8,
                            border: '1.5px solid var(--wp-border)',
                            fontSize: 14,
                          }}
                        />
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 4, width: 120 }}>
                        <label style={{ fontSize: 12, fontWeight: 600, color: 'var(--wp-text-muted)' }}>Color</label>
                        <input
                          type="color"
                          value={col.color}
                          onChange={(e) => {
                            const v = e.target.value;
                            setKanbanDraft((prev) =>
                              prev.map((c, i) => (i === index ? { ...c, color: v } : c))
                            );
                          }}
                          style={{ height: 40, border: 'none', cursor: 'pointer' }}
                        />
                      </div>
                      <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: 13, fontWeight: 600, color: 'var(--wp-text)' }}>
                        <input
                          type="radio"
                          name="kanban-done-col"
                          checked={!!col.isDone}
                          onChange={() => {
                            setKanbanDraft((prev) =>
                              prev.map((c, i) => ({ ...c, isDone: i === index }))
                            );
                          }}
                        />
                        Done column
                      </label>
                      <div style={{ display: 'flex', gap: 4 }}>
                        <button
                          type="button"
                          disabled={index === 0}
                          onClick={() => {
                            setKanbanDraft((prev) => {
                              if (index === 0) return prev;
                              const next = [...prev];
                              [next[index - 1], next[index]] = [next[index], next[index - 1]];
                              return next.map((c, i) => ({ ...c, order: i }));
                            });
                          }}
                          style={{
                            padding: 8,
                            borderRadius: 8,
                            border: '1px solid var(--wp-border)',
                            background: 'var(--wp-surface-2)',
                            color: 'var(--wp-text-muted)',
                            cursor: index === 0 ? 'not-allowed' : 'pointer',
                          }}
                        >
                          <ChevronUp size={16} />
                        </button>
                        <button
                          type="button"
                          disabled={index === kanbanDraft.length - 1}
                          onClick={() => {
                            setKanbanDraft((prev) => {
                              if (index >= prev.length - 1) return prev;
                              const next = [...prev];
                              [next[index], next[index + 1]] = [next[index + 1], next[index]];
                              return next.map((c, i) => ({ ...c, order: i }));
                            });
                          }}
                          style={{
                            padding: 8,
                            borderRadius: 8,
                            border: '1px solid var(--wp-border)',
                            background: 'var(--wp-surface-2)',
                            color: 'var(--wp-text-muted)',
                            cursor: index === kanbanDraft.length - 1 ? 'not-allowed' : 'pointer',
                          }}
                        >
                          <ChevronDown size={16} />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (kanbanDraft.length <= 1) {
                              toast.error('Keep at least one column.');
                              return;
                            }
                            setKanbanDraft((prev) => {
                              const next = prev.filter((_, i) => i !== index);
                              if (!next.some((c) => c.isDone) && next.length) {
                                next[next.length - 1] = { ...next[next.length - 1], isDone: true };
                              }
                              return next.map((c, i) => ({ ...c, order: i }));
                            });
                          }}
                          style={{
                            padding: '8px 12px',
                            borderRadius: 8,
                            border: '1px solid var(--wp-error-border)',
                            background: 'var(--wp-surface-2)',
                            color: 'var(--wp-error)',
                            fontWeight: 600,
                            fontSize: 12,
                          }}
                        >
                          Remove
                        </button>
                      </div>
                      <span style={{ fontSize: 11, color: 'var(--wp-text-subtle)', fontFamily: 'monospace' }}>id: {col.id}</span>
                    </UserRow>
                  ))}
                </div>
                <div style={{ marginTop: 16 }}>
                  <CreateUserButton
                    type="button"
                    onClick={() => {
                      setKanbanDraft((prev) => {
                        const n = prev.length + 1;
                        const id = `column-${Date.now()}`;
                        return [
                          ...prev,
                          {
                            id,
                            label: `New column ${n}`,
                            color: 'var(--wp-text-muted)',
                            order: prev.length,
                            isDone: false,
                          },
                        ];
                      });
                    }}
                  >
                    <UserPlus size={16} />
                    Add column
                  </CreateUserButton>
                </div>
              </UsersSection>
            )}
          </>
        ) : (
          <PlaceholderCard>
            <PlaceholderIcon size={36} color="var(--wp-primary)" />
            <h3>{activeTabDefinition.label}</h3>
            <p>{activeTabDefinition.description}</p>
            <ComingSoonTag>In roadmap</ComingSoonTag>
          </PlaceholderCard>
        )}
        </ContentArea>
      </SettingsLayout>

      {showCreateUserModal && (
        <ModalOverlay onClick={() => !isCreatingUser && setShowCreateUserModal(false)}>
          <ModalContent onClick={(e) => e.stopPropagation()}>
            <ModalHeader>
              <h2>{editingUser ? 'Edit User' : 'Create New User'}</h2>
              <CloseButton onClick={() => {
                if (!isCreatingUser) {
                  setShowCreateUserModal(false);
                  setEditingUser(null);
                  setNewUserForm({
                    firstName: '',
                    lastName: '',
                    email: '',
                    password: '',
                    roles: ['member'],
                    teams: [],
                  });
                }
              }} disabled={isCreatingUser}>
                <X size={20} />
              </CloseButton>
            </ModalHeader>
            <Form onSubmit={handleCreateUser}>
              <FormRow>
                <FormGroup>
                  <label htmlFor="firstName">First Name *</label>
                  <input
                    id="firstName"
                    type="text"
                    value={newUserForm.firstName}
                    onChange={(e) => setNewUserForm(prev => ({ ...prev, firstName: e.target.value }))}
                    placeholder="John"
                    required
                    disabled={isCreatingUser}
                  />
                </FormGroup>
                <FormGroup>
                  <label htmlFor="lastName">Last Name *</label>
                  <input
                    id="lastName"
                    type="text"
                    value={newUserForm.lastName}
                    onChange={(e) => setNewUserForm(prev => ({ ...prev, lastName: e.target.value }))}
                    placeholder="Doe"
                    required
                    disabled={isCreatingUser}
                  />
                </FormGroup>
              </FormRow>
              <FormGroup>
                <label htmlFor="email">Email *</label>
                <input
                  id="email"
                  type="email"
                  value={newUserForm.email}
                  onChange={(e) => setNewUserForm(prev => ({ ...prev, email: e.target.value }))}
                  placeholder="john.doe@example.com"
                  required
                  disabled={isCreatingUser}
                />
              </FormGroup>
              <FormGroup>
                <label htmlFor="password">
                  {editingUser ? 'Password (leave blank to keep current)' : 'Temporary password *'}
                </label>
                <input
                  id="password"
                  type="password"
                  value={newUserForm.password}
                  onChange={(e) => setNewUserForm(prev => ({ ...prev, password: e.target.value }))}
                  placeholder={editingUser ? 'Leave blank to keep current password' : 'User must change this on first login'}
                  required={!editingUser}
                  minLength={editingUser ? 0 : 6}
                  disabled={isCreatingUser}
                />
              </FormGroup>
              <FormGroup>
                <label>Roles *</label>
                <RoleCheckboxGroup>
                  {roleOptions.map(option => (
                    <RoleCheckbox key={option.value}>
                      <input
                        type="checkbox"
                        checked={newUserForm.roles.includes(option.value)}
                        onChange={() => handleRoleToggle(option.value)}
                        disabled={isCreatingUser}
                      />
                      <div>
                        <span>{option.label}</span>
                        <small>{option.description}</small>
                      </div>
                    </RoleCheckbox>
                  ))}
                </RoleCheckboxGroup>
              </FormGroup>
              {newUserIsClient && (
                <FormGroup>
                  <label htmlFor="support-project">Support project *</label>
                  <select
                    id="support-project"
                    value={newUserForm.supportProjectId || ''}
                    onChange={(e) => setNewUserForm(prev => ({ ...prev, supportProjectId: e.target.value }))}
                    disabled={isCreatingUser || !supportProjects}
                    required
                  >
                    <option value="">
                      {supportProjects ? 'Choose a project' : 'Loading projects…'}
                    </option>
                    {(supportProjects || []).map(p => (
                      <option key={p.id} value={p.id}>{p.name}</option>
                    ))}
                  </select>
                  <small style={{ color: 'var(--wp-text-muted)', fontSize: '12px' }}>
                    Every support ticket this client sends becomes tasks in this project.
                  </small>
                </FormGroup>
              )}
              {!newUserIsClient && (
              <FormGroup>
                <label>Teams</label>
                <RoleCheckboxGroup>
                  {teams.length > 0 ? (
                    teams.map(team => (
                      <RoleCheckbox key={team._id}>
                        <input
                          type="checkbox"
                          checked={newUserForm.teams.includes(team._id)}
                          onChange={() => {
                            setNewUserForm(prev => ({
                              ...prev,
                              teams: prev.teams.includes(team._id)
                                ? prev.teams.filter(t => t !== team._id)
                                : [...prev.teams, team._id],
                            }));
                          }}
                          disabled={isCreatingUser}
                        />
                        <div>
                          <span>{team.name}</span>
                          <small>{team.description || 'No description'}</small>
                        </div>
                      </RoleCheckbox>
                    ))
                  ) : (
                    <div style={{ padding: '12px', color: 'var(--wp-text-muted)', fontSize: '13px' }}>
                      No teams available. Create teams in the Teams & Permissions tab.
                    </div>
                  )}
                </RoleCheckboxGroup>
              </FormGroup>
              )}
              <ModalActions>
                <ModalButton
                  type="button"
                  className="secondary"
                  onClick={() => {
                    setShowCreateUserModal(false);
                    setEditingUser(null);
                    setNewUserForm({
                      firstName: '',
                      lastName: '',
                      email: '',
                      password: '',
                      roles: ['member'],
                      teams: [],
                    });
                  }}
                  disabled={isCreatingUser}
                >
                  Cancel
                </ModalButton>
                <ModalButton
                  type="submit"
                  className="primary"
                  disabled={isCreatingUser}
                >
                  {isCreatingUser ? (
                    <>
                      <Spinner size={14} style={{ display: 'inline-block', marginRight: '8px' }} />
                      {editingUser ? 'Updating...' : 'Creating...'}
                    </>
                  ) : (
                    editingUser ? 'Update User' : 'Create User'
                  )}
                </ModalButton>
              </ModalActions>
            </Form>
          </ModalContent>
        </ModalOverlay>
      )}

      {showCreateTeamModal && (
        <ModalOverlay onClick={() => !isCreatingUser && setShowCreateTeamModal(false)}>
          <ModalContent onClick={(e) => e.stopPropagation()} style={{ maxWidth: '700px' }}>
            <ModalHeader>
              <h2>{editingTeam ? 'Edit Team' : 'Create New Team'}</h2>
              <CloseButton onClick={() => !isCreatingUser && setShowCreateTeamModal(false)} disabled={isCreatingUser}>
                <X size={20} />
              </CloseButton>
            </ModalHeader>
            <Form onSubmit={handleCreateTeam}>
              <FormGroup>
                <label htmlFor="teamName">Team Name *</label>
                <input
                  id="teamName"
                  type="text"
                  value={newTeamForm.name}
                  onChange={(e) => setNewTeamForm(prev => ({ ...prev, name: e.target.value }))}
                  placeholder="e.g., Development Team"
                  required
                  disabled={isCreatingUser || (editingTeam?.isSystem)}
                />
              </FormGroup>
              <FormGroup>
                <label htmlFor="teamDescription">Description</label>
                <input
                  id="teamDescription"
                  type="text"
                  value={newTeamForm.description}
                  onChange={(e) => setNewTeamForm(prev => ({ ...prev, description: e.target.value }))}
                  placeholder="Brief description of the team's purpose"
                  disabled={isCreatingUser}
                />
              </FormGroup>
              <FormRow>
                <FormGroup>
                  <label htmlFor="teamColor">Color</label>
                  <input
                    id="teamColor"
                    type="color"
                    value={newTeamForm.color}
                    onChange={(e) => setNewTeamForm(prev => ({ ...prev, color: e.target.value }))}
                    disabled={isCreatingUser}
                    style={{ height: '48px', cursor: 'pointer' }}
                  />
                </FormGroup>
                <FormGroup>
                  <label htmlFor="teamIcon">Icon</label>
                  <input
                    id="teamIcon"
                    type="text"
                    value={newTeamForm.icon}
                    onChange={(e) => setNewTeamForm(prev => ({ ...prev, icon: e.target.value }))}
                    placeholder="users"
                    disabled={isCreatingUser}
                  />
                </FormGroup>
              </FormRow>
              <FormGroup>
                <label>Permissions</label>
                <div style={{ maxHeight: '300px', overflowY: 'auto', border: '1px solid var(--wp-border)', borderRadius: '8px', padding: '16px', background: 'var(--wp-surface-2)' }}>
                  {availablePermissions.length > 0 ? (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                      {availablePermissions.map(permission => {
                        const [category, action] = permission.split('.');
                        return (
                          <RoleCheckbox key={permission}>
                            <input
                              type="checkbox"
                              checked={newTeamForm.permissions.includes(permission)}
                              onChange={() => handlePermissionToggle(permission)}
                              disabled={isCreatingUser}
                            />
                            <div>
                              <span style={{ textTransform: 'capitalize' }}>{action || permission}</span>
                              <small style={{ display: 'block', marginTop: '2px' }}>
                                {category} • {permission}
                              </small>
                            </div>
                          </RoleCheckbox>
                        );
                      })}
                    </div>
                  ) : (
                    <ItemListSkeleton rows={4} label="Loading permissions" />
                  )}
                </div>
              </FormGroup>
              <ModalActions>
                <ModalButton
                  type="button"
                  className="secondary"
                  onClick={() => {
                    setShowCreateTeamModal(false);
                    setEditingTeam(null);
                    setNewTeamForm({
                      name: '',
                      description: '',
                      color: 'var(--wp-primary)',
                      icon: 'users',
                      permissions: [],
                    });
                  }}
                  disabled={isCreatingUser}
                >
                  Cancel
                </ModalButton>
                <ModalButton
                  type="submit"
                  className="primary"
                  disabled={isCreatingUser}
                >
                  {isCreatingUser ? (
                    <>
                      <Spinner size={14} style={{ display: 'inline-block', marginRight: '8px' }} />
                      {editingTeam ? 'Updating...' : 'Creating...'}
                    </>
                  ) : (
                    editingTeam ? 'Update Team' : 'Create Team'
                  )}
                </ModalButton>
              </ModalActions>
            </Form>
          </ModalContent>
        </ModalOverlay>
      )}

      {showDeleteUserModal && userToDelete && (
        <ConfirmModal onClick={cancelDeleteUser}>
          <ConfirmModalContent onClick={(e) => e.stopPropagation()}>
            <ConfirmModalHeader>
              <div className="icon-wrapper">
                <AlertTriangle />
              </div>
              <h3>Delete User</h3>
            </ConfirmModalHeader>
            <ConfirmModalBody>
              <p>Are you sure you want to delete this user? This action cannot be undone.</p>
              <div className="item-name">
                {userToDelete.fullName || [userToDelete.firstName, userToDelete.lastName].filter(Boolean).join(' ').trim() || userToDelete.email}
              </div>
            </ConfirmModalBody>
            <ConfirmModalActions>
              <ModalButton
                className="secondary"
                onClick={cancelDeleteUser}
                disabled={isDeletingUser === userToDelete._id}
              >
                <X size={16} style={{ marginRight: '8px' }} />
                Cancel
              </ModalButton>
              <ModalButton
                className="danger"
                onClick={confirmDeleteUser}
                disabled={isDeletingUser === userToDelete._id}
              >
                {isDeletingUser === userToDelete._id ? (
                  <>
                    <Spinner size={14} style={{ display: 'inline-block', marginRight: '8px' }} />
                    Deleting...
                  </>
                ) : (
                  <>
                    <Trash2 size={16} style={{ marginRight: '8px' }} />
                    Delete User
                  </>
                )}
              </ModalButton>
            </ConfirmModalActions>
          </ConfirmModalContent>
        </ConfirmModal>
      )}

      {showDeleteTeamModal && teamToDelete && (
        <ConfirmModal onClick={cancelDeleteTeam}>
          <ConfirmModalContent onClick={(e) => e.stopPropagation()}>
            <ConfirmModalHeader>
              <div className="icon-wrapper">
                <AlertTriangle />
              </div>
              <h3>Delete Team</h3>
            </ConfirmModalHeader>
            <ConfirmModalBody>
              <p>Are you sure you want to delete this team? Users assigned to this team will be removed from it.</p>
              <div className="item-name">
                {teamToDelete.name}
              </div>
            </ConfirmModalBody>
            <ConfirmModalActions>
              <ModalButton
                className="secondary"
                onClick={cancelDeleteTeam}
              >
                <X size={16} style={{ marginRight: '8px' }} />
                Cancel
              </ModalButton>
              <ModalButton
                className="danger"
                onClick={confirmDeleteTeam}
              >
                <Trash2 size={16} style={{ marginRight: '8px' }} />
                Delete Team
              </ModalButton>
            </ConfirmModalActions>
          </ConfirmModalContent>
        </ConfirmModal>
      )}
    </PageWrapper>
  );
};

export default SettingsPage;

