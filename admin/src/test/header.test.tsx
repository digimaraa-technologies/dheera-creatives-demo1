import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { Header } from '../components/Header';

describe('Header', () => {
  it('renders a View Live Website link that opens the live site in a new tab', () => {
    render(
      <MemoryRouter initialEntries={['/products']}>
        <Header onMenu={() => undefined} />
      </MemoryRouter>,
    );

    const link = screen.getByRole('link', { name: /View Live Website/i });
    expect(link).toHaveAttribute('href', 'https://dheera.digimaraa.in/');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  });
});
