import { useState } from 'react';
import { Classroom3D } from './components/Classroom3D';
import { INITIAL_STUDENTS } from './data/characters';
import { EnvironmentMode } from './types/classroom';

export default function App() {
  const [environment, setEnvironment] = useState<EnvironmentMode>('thiory');

  return (
    <main className="h-screen w-screen overflow-hidden bg-[#16211C]">
      <Classroom3D
        students={INITIAL_STUDENTS}
        environment={environment}
        onChangeEnvironment={setEnvironment}
      />
    </main>
  );
}
