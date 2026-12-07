import { Metadata } from 'next';
import { Suspense } from 'react';
import { PetList } from './_components/pet-list';

export const metadata: Metadata = {
  title: 'Thú cưng',
  description: 'Quản lý thông tin thú cưng và liên kết với chủ sở hữu',
};

function PetListFallback() {
  return (
    <div className="bg-background-base flex h-full min-h-0 w-full flex-col gap-2 p-3">
      <div className="bg-background-secondary h-10 w-full animate-pulse rounded-lg" />
      <div className="bg-background-secondary h-11 w-full animate-pulse rounded-lg" />
      <div className="bg-background-secondary flex-1 animate-pulse rounded-lg" />
    </div>
  );
}

export default function PetsPage() {
  return (
    <div className="flex h-full min-h-0 w-full min-w-0 flex-col">
      <Suspense fallback={<PetListFallback />}>
        <PetList />
      </Suspense>
    </div>
  );
}
