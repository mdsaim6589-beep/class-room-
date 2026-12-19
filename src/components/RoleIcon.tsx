import { BookOpenCheck, Flame, Smile, VolumeX } from 'lucide-react';
import { Archetype } from '../types/classroom';

interface RoleIconProps {
  archetype: Archetype;
  className?: string;
}

export function RoleIcon({ archetype, className = 'h-3.5 w-3.5' }: RoleIconProps) {
  switch (archetype) {
    case 'good':
      return <BookOpenCheck className={className} aria-hidden="true" />;
    case 'funny':
      return <Smile className={className} aria-hidden="true" />;
    case 'quiet':
      return <VolumeX className={className} aria-hidden="true" />;
    case 'brilliant':
      return <Flame className={className} aria-hidden="true" />;
  }
}
