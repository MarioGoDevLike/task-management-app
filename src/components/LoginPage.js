import React, { useState } from 'react';
import styled from 'styled-components';
import Logo from './Logo';
import { useForm } from 'react-hook-form';
import { authAPI } from '../services/api';
import { toast } from 'react-hot-toast';
import { InlineLoader } from './AppLoader';
import ThemeToggle from './ThemeToggle';

const Container = styled.div`
  min-height: 100vh;
  display: grid;
  grid-template-columns: minmax(380px, 1fr) minmax(420px, 560px);
  background: transparent;

  @media (max-width: 900px) {
    grid-template-columns: 1fr;
  }
`;

const BrandPanel = styled.aside`
  position: relative;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  padding: 40px 48px;
  overflow: hidden;
  background-color: rgba(10, 14, 26, 0.62);
  backdrop-filter: var(--wp-glass-blur);
  -webkit-backdrop-filter: var(--wp-glass-blur);
  border-right: 1px solid rgba(255, 255, 255, 0.06);
  /* Blueprint grid: fine 16px lines with a stronger 80px major grid. */
  background-image:
    linear-gradient(rgba(106, 161, 255, 0.09) 1px, transparent 1px),
    linear-gradient(90deg, rgba(106, 161, 255, 0.09) 1px, transparent 1px),
    linear-gradient(rgba(255, 255, 255, 0.025) 1px, transparent 1px),
    linear-gradient(90deg, rgba(255, 255, 255, 0.025) 1px, transparent 1px);
  background-size: 80px 80px, 80px 80px, 16px 16px, 16px 16px;
  color: #aab2bf;

  /* The blueprint grid drifts slowly. */
  animation: wp-grid-drift 60s linear infinite;

  @keyframes wp-grid-drift {
    to {
      background-position: 80px 80px, 80px 80px, 16px 16px, 16px 16px;
    }
  }

  > * {
    animation: wp-rise 700ms var(--wp-ease-out) backwards;
  }

  > *:nth-child(2) {
    animation-delay: 120ms;
  }

  > *:nth-child(3) {
    animation-delay: 240ms;
  }

  li {
    animation: wp-rise 600ms var(--wp-ease-out) backwards;
  }

  li:nth-child(1) { animation-delay: 300ms; }
  li:nth-child(2) { animation-delay: 380ms; }
  li:nth-child(3) { animation-delay: 460ms; }

  @media (max-width: 900px) {
    display: none;
  }

  .brand {
    display: flex;
    align-items: center;
    gap: 10px;
    color: #f1f3f6;
    font-weight: 700;
    font-size: 15px;
  }

  h2 {
    margin: 0 0 12px;
    max-width: 440px;
    font-size: 30px;
    line-height: 1.2;
    font-weight: 600;
    color: #f1f3f6;
  }

  p {
    margin: 0;
    max-width: 420px;
    font-size: 14px;
    line-height: 1.6;
  }

  ul {
    margin: 28px 0 0;
    padding: 0;
    list-style: none;
    display: grid;
    gap: 10px;
    font-size: 13px;
  }

  li {
    display: flex;
    align-items: center;
    gap: 10px;

    &::before {
      content: '';
      width: 6px;
      height: 6px;
      border-radius: 50%;
      background: #6aa1ff;
      box-shadow: 0 0 10px #6aa1ff;
    }
  }

  .foot {
    font-size: 12px;
    color: #737c89;
  }
`;

const FormPanel = styled.main`
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 48px 32px;
  background: var(--wp-surface);
  backdrop-filter: var(--wp-glass-blur);
  -webkit-backdrop-filter: var(--wp-glass-blur);
  border-left: 1px solid var(--wp-border);

  @media (max-width: 900px) {
    border-left: none;
    background: transparent;
    padding: 32px 20px;
  }
`;

const TopBar = styled.div`
  position: absolute;
  top: 16px;
  right: 16px;
`;

const FormInner = styled.div`
  animation: wp-pop-in 600ms var(--wp-ease-spring) 80ms backwards;
  width: 100%;
  max-width: 360px;

  .mobile-brand {
    display: none;
    margin-bottom: 24px;

    @media (max-width: 900px) {
      display: block;
    }
  }

  h1 {
    margin: 0 0 6px;
    font-size: 22px;
    font-weight: 600;
    color: var(--wp-text);
  }

  .lead {
    margin: 0 0 28px;
    font-size: 14px;
    color: var(--wp-text-muted);
  }

  .help {
    margin: 20px 0 0;
    font-size: 12px;
    color: var(--wp-text-subtle);
  }
`;

const Form = styled.form`
  display: flex;
  flex-direction: column;
  gap: 16px;
`;

const FormGroup = styled.div`
  display: flex;
  flex-direction: column;
  gap: 6px;
`;

const Label = styled.label`
  font-weight: 500;
  color: var(--wp-text);
  font-size: 13px;
`;

const Input = styled.input`
  height: 40px;
  padding: 0 12px;
  border: 1px solid ${(p) => (p.$error ? 'var(--wp-error)' : 'var(--wp-input-border)')};
  border-radius: var(--wp-radius);
  font-size: 14px;
  background: var(--wp-input-bg);
  color: var(--wp-text);

  &:focus {
    outline: none;
    border-color: ${(p) => (p.$error ? 'var(--wp-error)' : 'var(--wp-primary)')};
    box-shadow: 0 0 0 3px ${(p) => (p.$error ? 'var(--wp-error-bg)' : 'var(--wp-focus-ring)')};
  }

  &::placeholder {
    color: var(--wp-input-placeholder);
  }
`;

const ErrorMessage = styled.span`
  color: var(--wp-error);
  font-size: 12px;
`;

const Button = styled.button`
  height: 40px;
  margin-top: 4px;
  display: flex;
  align-items: center;
  justify-content: center;
  border: 1px solid var(--wp-primary);
  border-radius: var(--wp-radius);
  background: var(--wp-primary);
  color: var(--wp-on-primary);
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;

  &:hover:not(:disabled) {
    background: var(--wp-primary-hover);
    border-color: var(--wp-primary-hover);
  }

  &:disabled {
    opacity: 0.65;
    cursor: not-allowed;
  }
`;

const REMEMBER_KEY = 'workpilot-remember-me';

function readRememberMe() {
  try {
    return localStorage.getItem(REMEMBER_KEY) !== '0';
  } catch {
    return true;
  }
}

const Remember = styled.label`
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
  color: var(--wp-text-muted);
  cursor: pointer;
  user-select: none;

  input {
    width: 15px;
    height: 15px;
    accent-color: var(--wp-primary);
    cursor: pointer;
  }
`;

const LoginPage = ({ onLogin }) => {
  const [isLoading, setIsLoading] = useState(false);
  const { register, handleSubmit, formState: { errors } } = useForm({
    defaultValues: { rememberMe: readRememberMe() },
  });

  const onSubmit = async (data) => {
    setIsLoading(true);
    try {
      try {
        localStorage.setItem(REMEMBER_KEY, data.rememberMe ? '1' : '0');
      } catch {
        /* storage unavailable: the choice just isn't remembered next time */
      }
      const response = await authAPI.login(data);
      const { token, user } = response.data;
      localStorage.setItem('token', token);
      localStorage.setItem('user', JSON.stringify(user));
      toast.success('Welcome back!');
      onLogin(user);
    } catch (error) {
      const message = error.response?.data?.message || 'Login failed. Please try again.';
      toast.error(message);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <Container>
      <BrandPanel aria-hidden>
        <div className="brand">
          <Logo size={34} tone="light" />
        </div>
        <div>
          <h2>Engineering work, planned and delivered.</h2>
          <p>One place for project boards, deadlines and team assignments.</p>
          <ul>
            <li>Project boards with drag-and-drop workflow</li>
            <li>Due dates, priorities and overdue tracking</li>
            <li>Role-based access for teams and admins</li>
          </ul>
        </div>
        <div className="foot">© {new Date().getFullYear()} Workly</div>
      </BrandPanel>

      <FormPanel>
        <TopBar>
          <ThemeToggle compact />
        </TopBar>
        <FormInner>
          <div className="mobile-brand">
            <Logo size={32} />
          </div>
          <h1>Sign in</h1>
          <p className="lead">Use your company account to access the workspace.</p>

          <Form onSubmit={handleSubmit(onSubmit)} noValidate>
            <FormGroup>
              <Label htmlFor="email">Work email</Label>
              <Input
                id="email"
                type="email"
                autoComplete="email"
                autoFocus
                placeholder="name@company.com"
                aria-invalid={!!errors.email}
                aria-describedby={errors.email ? 'email-error' : undefined}
                {...register('email', {
                  required: 'Email is required',
                  pattern: { value: /^\S+@\S+$/i, message: 'Invalid email address' },
                })}
                $error={errors.email}
              />
              {errors.email && <ErrorMessage id="email-error" role="alert">{errors.email.message}</ErrorMessage>}
            </FormGroup>

            <FormGroup>
              <Label htmlFor="password">Password</Label>
              <Input
                id="password"
                type="password"
                autoComplete="current-password"
                placeholder="Enter your password"
                aria-invalid={!!errors.password}
                aria-describedby={errors.password ? 'password-error' : undefined}
                {...register('password', { required: 'Password is required' })}
                $error={errors.password}
              />
              {errors.password && <ErrorMessage id="password-error" role="alert">{errors.password.message}</ErrorMessage>}
            </FormGroup>

            <Remember>
              <input type="checkbox" {...register('rememberMe')} />
              Remember me
            </Remember>

            <Button type="submit" disabled={isLoading}>
              {isLoading ? <InlineLoader message="Signing in" /> : 'Sign in'}
            </Button>
          </Form>
          <p className="help">Need access? Ask your workspace administrator for an account.</p>
        </FormInner>
      </FormPanel>
    </Container>
  );
};

export default LoginPage;
