import { Metadata } from 'next';
import { Suspense } from 'react';
import { OrderList } from './_components/order-list';

export const metadata: Metadata = {
  title: 'Đơn hàng',
  description: 'Danh sách và trạng thái đơn hàng',
};

function OrderListLoading() {
  return (
    <div className="bg-background-base flex h-full min-h-0 w-full flex-col gap-2 p-3">
      <div className="bg-background-secondary h-10 w-full animate-pulse rounded-lg" />
      <div className="bg-background-secondary h-11 w-full animate-pulse rounded-lg" />
      <div className="bg-background-secondary flex-1 animate-pulse rounded-lg" />
    </div>
  );
}

export default function OrdersPage() {
  return (
    <div className="flex h-full min-h-0 w-full min-w-0 flex-col">
      <Suspense fallback={<OrderListLoading />}>
        <OrderList />
      </Suspense>
    </div>
  );
}
