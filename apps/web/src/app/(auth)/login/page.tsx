import React, { Suspense } from 'react';
import type { Metadata } from 'next';
import Image from 'next/image';
import { LoginForm } from './_components/login-form';
import { getPublicLoginBranding } from './login-branding';

export const metadata: Metadata = {
  title: 'Đăng nhập',
};

export default async function LoginPage() {
  const branding = await getPublicLoginBranding();

  return (
    <div className="bg-background-base relative flex min-h-screen overflow-hidden">
      {/* Decorative gradient blobs */}
      <div
        className="animate-spin-slow absolute left-[-10%] top-[-20%] h-[60%] w-[50%] rounded-full opacity-30"
        style={{
          background: 'radial-gradient(circle, var(--color-primary-500) 0%, transparent 70%)',
          filter: 'blur(100px)',
        }}
      />
      <div
        className="absolute bottom-[-20%] right-[-10%] h-[60%] w-[60%] rounded-full opacity-20"
        style={{
          background: 'radial-gradient(circle, var(--color-accent-500) 0%, transparent 60%)',
          filter: 'blur(80px)',
        }}
      />

      {/* Main flat container wrapping both sides */}
      <div className="bg-background-secondary border-border relative z-10 mx-auto my-6 flex max-w-5xl flex-1 overflow-hidden rounded-2xl border shadow-lg sm:my-10">
        {/* ---- Left panel — Brand ---- */}
        <div
          className="relative hidden flex-1 flex-col justify-between overflow-hidden p-12 text-white lg:flex"
          style={{
            background:
              'linear-gradient(135deg, var(--color-primary-500) 0%, var(--color-primary-700) 100%)',
          }}
        >
          {/* Decorative circles inside left panel */}
          <div className="absolute inset-0 overflow-hidden" aria-hidden="true">
            <div className="absolute right-[-80px] top-[-120px] h-[400px] w-[400px] rounded-full bg-white/5" />
            <div className="absolute bottom-[80px] left-[-60px] h-[300px] w-[300px] rounded-full bg-white/5" />
          </div>

          <div className="relative z-10 flex items-center gap-4">
            {branding.shopLogo ? (
              <Image
                src={branding.shopLogo}
                alt={branding.shopName}
                width={56}
                height={56}
                className="h-14 w-14 object-contain"
                unoptimized
              />
            ) : (
              <div className="flex h-14 w-14 items-center justify-center overflow-hidden rounded-2xl border border-white/30 bg-white/20 text-3xl shadow-lg backdrop-blur-xl">
                🐾
              </div>
            )}
            <div>
              <p className="text-xl font-bold leading-tight">{branding.shopName}</p>
            </div>
          </div>

          <div className="relative z-10">
            <h2 className="mb-4 text-4xl font-extrabold leading-tight">
              Quản lý bán hàng
              <br />
              <span className="text-white/70">Chuyên nghiệp & dễ thao tác</span>
            </h2>
            <p className="max-w-[360px] text-lg text-white/80">
              Trải nghiệm hệ thống mượt mà, quản lý mọi dịch vụ dễ dàng với giao diện hiện đại.
            </p>

            <div className="mt-8 flex flex-wrap gap-2">
              {['💅 Grooming', '🏨 Hotel', '📦 Tồn kho', '💰 POS'].map((feat) => (
                <span
                  key={feat}
                  className="rounded-full border border-white/20 bg-white/10 px-4 py-1.5 text-sm font-semibold text-white shadow-sm backdrop-blur-md"
                >
                  {feat}
                </span>
              ))}
            </div>
          </div>

          <div className="relative z-10">
            <p className="text-sm text-white/50">© 2026 Powered by Phan Thanh</p>
          </div>
        </div>

        {/* ---- Right panel — Login form ---- */}
        <div className="flex flex-[0.8] items-center justify-center bg-transparent p-8">
          <Suspense
            fallback={
              <div className="border-primary-500 h-8 w-8 animate-spin rounded-full border-4 border-t-transparent" />
            }
          >
            <LoginForm />
          </Suspense>
        </div>
      </div>
    </div>
  );
}
