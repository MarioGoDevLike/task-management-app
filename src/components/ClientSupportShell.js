import React from 'react';
import styled from 'styled-components';
import { LogOut } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import ThemeToggle from './ThemeToggle';
import SupportPage from './SupportPage';
import Logo from './Logo';

/**
 * Full-screen view for client accounts: no sidebar, no workspace UI —
 * just the support form and their tickets, plus sign out.
 */

const Shell = styled.div`
  min-height: 100vh;
  display: flex;
  flex-direction: column;
`;

const Header = styled.header`
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 20px;
  border-bottom: 1px solid var(--wp-border);
  background: var(--wp-surface);
  backdrop-filter: var(--wp-glass-blur);
  -webkit-backdrop-filter: var(--wp-glass-blur);

  .brand {
    display: flex;
    align-items: center;
    gap: 10px;
    font-weight: 700;
    font-size: 14px;
    color: var(--wp-text);
  }

  .divider {
    width: 1px;
    height: 18px;
    background: var(--wp-border);
  }

  .section {
    font-weight: 600;
    font-size: 13px;
    color: var(--wp-text-muted);
  }

  .spacer {
    flex: 1;
  }

  .who {
    font-size: 13px;
    color: var(--wp-text-muted);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    min-width: 0;
  }

  @media (max-width: 520px) {
    padding: 10px 12px;

    .who {
      display: none;
    }
  }
`;

const SignOut = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 32px;
  padding: 0 12px;
  border: 1px solid var(--wp-border);
  border-radius: var(--wp-radius);
  background: var(--wp-surface);
  color: var(--wp-text);
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;

  &:hover {
    border-color: var(--wp-error-border);
    color: var(--wp-error);
  }
`;

const Main = styled.main`
  flex: 1;
  overflow-y: auto;
`;

export default function ClientSupportShell() {
  const { user, logout } = useAuth();
  return (
    <Shell>
      <Header>
        <div className="brand">
          <Logo size={26} />
          <span className="divider" aria-hidden />
          <span className="section">Support</span>
        </div>
        <div className="spacer" />
        <span className="who">{user?.fullName || user?.email}</span>
        <ThemeToggle compact />
        <SignOut type="button" onClick={logout}>
          <LogOut size={14} />
          Sign out
        </SignOut>
      </Header>
      <Main>
        <SupportPage />
      </Main>
    </Shell>
  );
}
