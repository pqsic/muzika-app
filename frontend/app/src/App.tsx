import { useEffect, useState } from 'react'
import { BrowserRouter, Navigate, Outlet, Route, Routes } from 'react-router-dom'
import { isSignedIn, setSignOutHandler } from './api/api'
import { Header } from './components/Header'
import { Player } from './components/Player'
import { PlayerProvider } from './player/PlayerContext'
import { SessionProvider } from './session/SessionContext'
import { AuthPage } from './pages/AuthPage'
import { HomePage } from './pages/HomePage'
import { PlaylistPage } from './pages/PlaylistPage'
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
  const [signedIn, setSignedIn] = useState(isSignedIn)
  useEffect(() => setSignOutHandler(() => setSignedIn(false)), [])

  if (!signedIn) return <AuthPage onSignedIn={() => setSignedIn(true)} />
  return (
    <SessionProvider>
      <PlayerProvider>
        <BrowserRouter>
          <Routes>
            <Route element={<Layout />}>
              <Route index element={<HomePage />} />
              <Route path="istrazi" element={<SearchPage />} />
              <Route path="u/:username" element={<ProfilePage />} />
              <Route path="plej-lista/:id" element={<PlaylistPage />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Route>
          </Routes>
        </BrowserRouter>
      </PlayerProvider>
    </SessionProvider>
  )
}
