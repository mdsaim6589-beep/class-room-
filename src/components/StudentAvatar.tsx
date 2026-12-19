import { useMemo } from 'react';
import { buildStudentAnimeSpec, getAnimeExpressionForEnv } from '../anime/oakridgeCast';
import { EnvironmentMode, Student } from '../types/classroom';
import { AnimePortrait } from './AnimePortrait';

interface StudentAvatarProps {
  student: Student;
  environment?: EnvironmentMode;
  size?: number | 'sm' | 'md' | 'lg';
  className?: string;
}

const SIZE_MAP = {
  sm: 36,
  md: 44,
  lg: 72,
} as const;

const ARCHETYPE_BG: Record<Student['archetype'], string> = {
  good: '#E8F0EC',
  funny: '#F7EFE0',
  quiet: '#E7EEF5',
  brilliant: '#F4E8E7',
};

export function StudentAvatar({
  student,
  environment = 'free',
  size = 44,
  className = '',
}: StudentAvatarProps) {
  const px = typeof size === 'number' ? size : SIZE_MAP[size];
  const spec = useMemo(() => buildStudentAnimeSpec(student), [student]);
  const options = useMemo(
    () => getAnimeExpressionForEnv('student', student.archetype, environment, student.rollNumber),
    [student.archetype, student.rollNumber, environment],
  );

  return (
    <div
      className={`shrink-0 overflow-hidden rounded-full border border-[#C9C1B2] shadow-xs ${className}`}
      style={{ width: px, height: px }}
    >
      <AnimePortrait
        spec={spec}
        size={px}
        mode="bust"
        bg={ARCHETYPE_BG[student.archetype]}
        options={options}
        label={student.name}
      />
    </div>
  );
}
