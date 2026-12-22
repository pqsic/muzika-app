import { BrowserRouter, Navigate, Outlet, Route, Routes } from 'react-router-dom'
import { Header } from './components/Header'
import { Player } from './components/Player'
import { PlayerProvider } from './player/PlayerContext'
import { SessionProvider } from './session/SessionContext'
import { HomePage } from './pages/HomePage'
import { ProfilePage } from './pages/ProfilePage'
import { SearchPage } from './pages/SearchPage'

function Layout() {
  return (
    <>
      <Header />
      <main className="mx-auto max-w-6xl px-7 pt-8 pb-32">
        <Outlet />
      </main>
      <Player />
    </>
  )
}

export default function App() {
  return (
    <SessionProvider>
      <PlayerProvider>
        <BrowserRouter>
          <Routes>
            <Route element={<Layout />}>
              <Route index element={<HomePage />} />
              <Route path="istrazi" element={<SearchPage />} />
              <Route path="u/:username" element={<ProfilePage />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Route>
          </Routes>
        </BrowserRouter>
      </PlayerProvider>
    </SessionProvider>
  )
}
