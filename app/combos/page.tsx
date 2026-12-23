import React from 'react';
import type { Metadata } from 'next';
import CombosClient from './CombosClient';

export const metadata: Metadata = {
  title: 'Aquarium Fish Combo Packages & Bundles',
  description: 'Shop curated live aquarium fish and plant combo bundles online in India. Save more with safe oxygenated shipping and live-arrival guarantee.',
  keywords: ['aquarium fish combo', 'fish bundle deals', 'aquarium starter pack', 'live fish combo India', 'NeoBlue combo'],
  alternates: {
    canonical: 'https://neoblue.in/combos',
  },
};

export default function CombosPage() {
  return <CombosClient />;
}
