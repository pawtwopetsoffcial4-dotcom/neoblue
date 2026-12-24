import React from 'react';
import type { Metadata } from 'next';
import BlogClient from './BlogClient';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: "Aquarium Fish Care Guides & Setup Blog",
  description: "Learn aquarium fish care, aquascaping setup, water parameters, and breeding tips with practical guides from the NeoBlue team in India.",
  keywords: ["aquarium fish care guide", "aquascaping setup tips", "fish breeding guides", "aquatic pets insights", "NeoBlue blog"],
  alternates: {
    canonical: 'https://neoblue.in/blog',
  },
};

export default function BlogPage() {
  return <BlogClient />;
}
