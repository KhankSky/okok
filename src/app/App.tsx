import { Link, Route, Routes } from 'react-router-dom'

function Home() {
  return (
    <main className="mx-auto grid min-h-svh w-full max-w-lg place-items-center px-6">
      <h1 className="text-4xl font-semibold tracking-tight">FocusFlow</h1>
    </main>
  )
}

function NotFound() {
  return (
    <main className="mx-auto flex min-h-svh w-full max-w-lg flex-col justify-center gap-4 px-6">
      <h1 className="text-2xl font-semibold">Không tìm thấy trang</h1>
      <Link to="/" className="min-h-11 content-center text-[#ff625f] underline">
        Về Trang chủ
      </Link>
    </main>
  )
}

export function App() {
  return (
    <Routes>
      <Route index element={<Home />} />
      <Route path="*" element={<NotFound />} />
    </Routes>
  )
}
