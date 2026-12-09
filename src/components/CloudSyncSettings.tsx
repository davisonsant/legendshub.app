import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { db } from '../lib/db';
import {
  type GoogleUser,
  type DriveBackupMeta,
  type CloudBackupPayload,
  requestGoogleAccessToken,
  fetchGoogleUserProfile,
  searchBackupFile,
  createBackupFile,
  updateBackupFile,
  downloadBackupFile,
  isGoogleAuthCancelled,
  isGoogleAuthBlocked,
} from '../services/googleDriveService';

interface CloudSyncSettingsProps {
  theme: 'light' | 'dark' | 'system' | 'clock' | string;
  colorTheme?: string;
  userAvatar: string;
  userName: string;
  language: string;
  onRefreshData?: () => void;
}

export function CloudSyncSettings({
  theme,
  colorTheme,
  userAvatar,
  userName,
  language,
  onRefreshData,
}: CloudSyncSettingsProps) {
  const isPt = language !== 'English (US)' && language !== 'Español';
  const isEn = language === 'English (US)';

  // Authentication State
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [googleUser, setGoogleUser] = useState<GoogleUser | null>(() => {
    const saved = localStorage.getItem('gaminghub_google_user_cache');
    if (saved) {
      try {
        return JSON.parse(saved);
      } catch {
        return null;
      }
    }
    return null;
  });

  // Operation States
  const [isLoadingAuth, setIsLoadingAuth] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isRestoring, setIsRestoring] = useState(false);
  const [lastSyncTime, setLastSyncTime] = useState<string | null>(() => {
    return localStorage.getItem('gaminghub_last_cloud_sync');
  });

  // Alert/Feedback toast
  const [notification, setNotification] = useState<{
    type: 'success' | 'error' | 'info';
    message: string;
  } | null>(null);

  // Restore Confirmation Modal
  const [restoreCandidate, setRestoreCandidate] = useState<{
    fileMeta: DriveBackupMeta;
    payload: CloudBackupPayload;
  } | null>(null);

  const showToast = (type: 'success' | 'error' | 'info', message: string) => {
    setNotification({ type, message });
    setTimeout(() => {
      setNotification(null);
    }, 5000);
  };

  // Google Connect - Immediately opens Google OAuth login popup
  const handleConnectGoogle = async () => {
    setIsLoadingAuth(true);
    try {
      const token = await requestGoogleAccessToken();
      setAccessToken(token);

      // Fetch user profile
      const user = await fetchGoogleUserProfile(token);
      setGoogleUser(user);
      localStorage.setItem('gaminghub_google_user_cache', JSON.stringify(user));

      showToast(
        'success',
        isPt
          ? `Conectado com sucesso como ${user.name || user.email}!`
          : `Connected successfully as ${user.name || user.email}!`
      );
    } catch (err: any) {
      if (isGoogleAuthCancelled(err)) {
        showToast('info', isPt ? 'Autenticação com Google cancelada.' : 'Google sign-in was cancelled.');
      } else if (isGoogleAuthBlocked(err)) {
        showToast(
          'error',
          isPt
            ? 'O popup do Google foi bloqueado pelo navegador. Por favor, permita popups.'
            : 'Google popup was blocked by browser. Please allow popups.'
        );
      } else {
        console.error('Google Auth Error:', err);
        showToast(
          'error',
          err?.message ||
            (isPt ? 'Erro ao autenticar com o Google.' : 'Error authenticating with Google.')
        );
      }
    } finally {
      setIsLoadingAuth(false);
    }
  };

  // Google Disconnect
  const handleDisconnectGoogle = () => {
    setAccessToken(null);
    setGoogleUser(null);
    localStorage.removeItem('gaminghub_google_user_cache');
    showToast(
      'info',
      isPt ? 'Conta Google desconectada.' : 'Google account disconnected.'
    );
  };

  // Action 1: Salvar na Nuvem (Backup)
  const handleSaveToCloud = async () => {
    let token = accessToken;
    if (!token) {
      setIsSaving(true);
      try {
        token = await requestGoogleAccessToken();
        setAccessToken(token);
        const user = await fetchGoogleUserProfile(token);
        setGoogleUser(user);
        localStorage.setItem('gaminghub_google_user_cache', JSON.stringify(user));
      } catch (authErr: any) {
        setIsSaving(false);
        if (isGoogleAuthCancelled(authErr)) {
          showToast('info', isPt ? 'Autenticação cancelada.' : 'Sign-in cancelled.');
        } else if (isGoogleAuthBlocked(authErr)) {
          showToast('error', isPt ? 'Popup bloqueado pelo navegador.' : 'Popup blocked by browser.');
        } else {
          showToast(
            'error',
            authErr?.message ||
              (isPt ? 'Falha ao autenticar com o Google.' : 'Failed to authenticate with Google.')
          );
        }
        return;
      }
    }

    setIsSaving(true);
    try {
      // Gather local database state
      const games = await db.games.toArray();
      const disks = await db.disks.toArray();
      const roadmap = await db.roadmap.toArray();
      const changelog = await db.changelog.toArray();
      const settings = await db.settings.get('current');

      const now = new Date();

      const payload: CloudBackupPayload = {
        games,
        disks,
        roadmap,
        changelog,
        theme: settings?.theme || theme,
        colorTheme: settings?.colorTheme || colorTheme || 'padrao',
        userAvatar: settings?.userAvatar || userAvatar,
        userName: settings?.userName || userName,
        language: settings?.language || language,
        version: '1.7.1',
        exportedAt: now.toISOString(),
        timestamp: Date.now(),
      };

      // Search if file already exists in user's Drive
      const existingFile = await searchBackupFile(token);

      if (existingFile) {
        // Overwrite existing file
        await updateBackupFile(token, existingFile.id, payload);
      } else {
        // Create new file
        await createBackupFile(token, payload, 'gaminghub_backup.json', true);
      }

      const syncTimeString = `${now.toLocaleDateString(isPt ? 'pt-BR' : 'en-US')} ${now.toLocaleTimeString(isPt ? 'pt-BR' : 'en-US', { hour: '2-digit', minute: '2-digit' })}`;
      setLastSyncTime(syncTimeString);
      localStorage.setItem('gaminghub_last_cloud_sync', syncTimeString);

      showToast(
        'success',
        isPt
          ? `Backup salvo na nuvem com sucesso! (${games.length} jogos sincronizados)`
          : `Backup saved to the cloud successfully! (${games.length} games synced)`
      );
    } catch (err: any) {
      console.error('Cloud Save Error:', err);
      showToast(
        'error',
        err?.message || (isPt ? 'Erro ao salvar backup no Google Drive.' : 'Error saving backup to Google Drive.')
      );
    } finally {
      setIsSaving(false);
    }
  };

  // Action 2: Sincronizar / Restaurar da Nuvem (Restore)
  const handleStartRestore = async () => {
    let token = accessToken;
    if (!token) {
      setIsRestoring(true);
      try {
        token = await requestGoogleAccessToken();
        setAccessToken(token);
        const user = await fetchGoogleUserProfile(token);
        setGoogleUser(user);
        localStorage.setItem('gaminghub_google_user_cache', JSON.stringify(user));
      } catch (authErr: any) {
        setIsRestoring(false);
        if (isGoogleAuthCancelled(authErr)) {
          showToast('info', isPt ? 'Autenticação cancelada.' : 'Sign-in cancelled.');
        } else if (isGoogleAuthBlocked(authErr)) {
          showToast('error', isPt ? 'Popup bloqueado pelo navegador.' : 'Popup blocked by browser.');
        } else {
          showToast(
            'error',
            authErr?.message ||
              (isPt ? 'Falha ao autenticar com o Google.' : 'Failed to authenticate with Google.')
          );
        }
        return;
      }
    }

    setIsRestoring(true);
    try {
      // Find backup file in Google Drive
      const file = await searchBackupFile(token);
      if (!file) {
        showToast(
          'info',
          isPt
            ? 'Nenhum arquivo "gaminghub_backup.json" foi encontrado na sua conta Google Drive.'
            : 'No "gaminghub_backup.json" file found in your Google Drive.'
        );
        setIsRestoring(false);
        return;
      }

      // Download content
      const payload = await downloadBackupFile(token, file.id);

      // Open confirmation modal
      setRestoreCandidate({
        fileMeta: file,
        payload,
      });
    } catch (err: any) {
      console.error('Cloud Restore Search Error:', err);
      showToast(
        'error',
        err?.message || (isPt ? 'Erro ao buscar backup no Google Drive.' : 'Error retrieving backup from Google Drive.')
      );
    } finally {
      setIsRestoring(false);
    }
  };

  // Confirm and apply restore
  const handleConfirmRestore = async () => {
    if (!restoreCandidate) return;
    const { payload } = restoreCandidate;

    setIsRestoring(true);
    try {
      // Restore Games
      if (Array.isArray(payload.games)) {
        await db.games.clear();
        await db.games.bulkAdd(payload.games);
      }

      // Restore Disks
      if (Array.isArray(payload.disks) && payload.disks.length > 0) {
        await db.disks.clear();
        await db.disks.bulkAdd(payload.disks);
      }

      // Restore Roadmap
      if (Array.isArray(payload.roadmap) && payload.roadmap.length > 0) {
        await db.roadmap.clear();
        await db.roadmap.bulkAdd(payload.roadmap);
      }

      // Restore Changelog
      if (Array.isArray(payload.changelog) && payload.changelog.length > 0) {
        await db.changelog.clear();
        await db.changelog.bulkAdd(payload.changelog);
      }

      // Restore Settings
      if (payload.theme || payload.colorTheme || payload.userAvatar || payload.userName || payload.language) {
        const currentSettings = (await db.settings.get('current')) || { id: 'current', theme, userAvatar, userName };
        await db.settings.put({
          ...currentSettings,
          theme: payload.theme || currentSettings.theme,
          colorTheme: payload.colorTheme || currentSettings.colorTheme || 'padrao',
          userAvatar: payload.userAvatar || currentSettings.userAvatar,
          userName: payload.userName || currentSettings.userName,
          language: payload.language || currentSettings.language,
        });
      }

      const now = new Date();
      const syncTimeString = `${now.toLocaleDateString(isPt ? 'pt-BR' : 'en-US')} ${now.toLocaleTimeString(isPt ? 'pt-BR' : 'en-US', { hour: '2-digit', minute: '2-digit' })}`;
      setLastSyncTime(syncTimeString);
      localStorage.setItem('gaminghub_last_cloud_sync', syncTimeString);

      setRestoreCandidate(null);
      showToast(
        'success',
        isPt
          ? 'Biblioteca e dados restaurados com sucesso da nuvem!'
          : 'Library and data restored successfully from cloud!'
      );

      if (onRefreshData) {
        onRefreshData();
      }
    } catch (err: any) {
      console.error('Restore applying error:', err);
      showToast(
        'error',
        isPt ? `Erro ao aplicar restauração: ${err.message}` : `Error applying restore: ${err.message}`
      );
    } finally {
      setIsRestoring(false);
    }
  };

  return (
    <section className="bg-surface-container-low/50 backdrop-blur-md p-8 rounded-2xl border border-outline-variant/30 shadow-sm space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-4">
          <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center text-primary">
            <span className="material-symbols-outlined text-2xl">cloud_sync</span>
          </div>
          <div>
            <h2 className="font-display text-xl font-bold text-on-surface uppercase tracking-tight">
              {isPt ? 'Nuvem' : (isEn ? 'Cloud Sync' : 'Nube')}
            </h2>
            <p className="text-xs text-on-surface-variant font-medium">
              {isPt
                ? 'Sincronize e faça backup da sua biblioteca no Google Drive'
                : 'Sync and backup your gaming library with Google Drive'}
            </p>
          </div>
        </div>

        {/* Last Sync Timestamp Badge */}
        {lastSyncTime && (
          <span className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1 bg-surface-container rounded-full text-[10px] font-bold text-on-surface-variant border border-outline-variant/20">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
            {isPt ? 'Último backup:' : 'Last sync:'} {lastSyncTime}
          </span>
        )}
      </div>

      {/* Notification Banner */}
      <AnimatePresence>
        {notification && (
          <motion.div
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            className={`p-3 rounded-xl flex items-center gap-3 text-xs font-semibold ${
              notification.type === 'success'
                ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20'
                : notification.type === 'error'
                ? 'bg-error/10 text-error border border-error/20'
                : 'bg-primary/10 text-primary border border-primary/20'
            }`}
          >
            <span className="material-symbols-outlined text-base">
              {notification.type === 'success' ? 'check_circle' : notification.type === 'error' ? 'error' : 'info'}
            </span>
            <span className="flex-1">{notification.message}</span>
            <button
              onClick={() => setNotification(null)}
              className="text-on-surface-variant hover:text-on-surface transition-colors cursor-pointer"
            >
              <span className="material-symbols-outlined text-sm">close</span>
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Google Account Authentication Card */}
      <div className="bg-surface-container-high/30 p-5 rounded-xl border border-outline-variant/20">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            {googleUser?.picture ? (
              <img
                src={googleUser.picture}
                alt={googleUser.name}
                className="w-11 h-11 rounded-full border-2 border-primary/20 object-cover shadow-sm"
              />
            ) : (
              <div className="w-11 h-11 rounded-full bg-surface-container flex items-center justify-center text-on-surface-variant border border-outline-variant/20">
                <span className="material-symbols-outlined text-2xl">account_circle</span>
              </div>
            )}
            <div>
              <div className="flex items-center gap-2">
                <span className="text-sm font-bold text-on-surface">
                  {googleUser?.name || (isPt ? 'Conta Google' : 'Google Account')}
                </span>
                <span
                  className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${
                    googleUser
                      ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20'
                      : 'bg-surface-container text-on-surface-variant border border-outline-variant/20'
                  }`}
                >
                  {googleUser
                    ? isPt
                      ? 'Conectado'
                      : 'Connected'
                    : isPt
                    ? 'Desconectado'
                    : 'Disconnected'}
                </span>
              </div>
              <p className="text-xs text-on-surface-variant font-mono mt-0.5">
                {googleUser?.email ||
                  (isPt
                    ? 'Conecte sua conta para salvar backups no Google Drive'
                    : 'Connect your account to save backups in Google Drive')}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 self-end sm:self-center">
            {googleUser ? (
              <button
                type="button"
                onClick={handleDisconnectGoogle}
                className="px-4 py-2 border border-outline-variant/30 text-on-surface hover:bg-error/10 hover:text-error hover:border-error/30 rounded-xl text-xs font-bold transition-all active:scale-95 cursor-pointer flex items-center gap-1.5"
              >
                <span className="material-symbols-outlined text-sm">logout</span>
                {isPt ? 'Desconectar' : 'Disconnect'}
              </button>
            ) : (
              <button
                type="button"
                onClick={handleConnectGoogle}
                disabled={isLoadingAuth}
                className="px-4 py-2.5 bg-primary text-on-primary rounded-xl text-xs font-bold hover:brightness-110 shadow-md shadow-primary/20 transition-all active:scale-95 cursor-pointer flex items-center gap-2 disabled:opacity-50"
              >
                {isLoadingAuth ? (
                  <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                ) : (
                  <svg className="w-4 h-4 fill-current" viewBox="0 0 24 24">
                    <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4"/>
                    <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/>
                    <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" fill="#FBBC05"/>
                    <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" fill="#EA4335"/>
                  </svg>
                )}
                {isPt ? 'Conectar Conta Google' : 'Connect Google Account'}
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Cloud Sync Action Buttons */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {/* Button 1: Salvar na Nuvem (Backup) */}
        <button
          type="button"
          onClick={handleSaveToCloud}
          disabled={isSaving || isRestoring}
          className="p-4 bg-primary text-on-primary rounded-xl font-bold text-xs shadow-lg shadow-primary/20 hover:brightness-110 active:scale-95 transition-all flex items-center justify-center gap-2.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {isSaving ? (
            <>
              <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
              <span>{isPt ? 'Salvando na Nuvem...' : 'Saving to Cloud...'}</span>
            </>
          ) : (
            <>
              <span className="material-symbols-outlined text-[20px]">cloud_upload</span>
              <span>{isPt ? 'Salvar na Nuvem' : 'Save to Cloud'}</span>
            </>
          )}
        </button>

        {/* Button 2: Sincronizar / Restaurar da Nuvem (Restore) */}
        <button
          type="button"
          onClick={handleStartRestore}
          disabled={isSaving || isRestoring}
          className="p-4 border border-outline-variant/30 text-on-surface bg-surface-container-high/40 hover:bg-surface-container-high rounded-xl font-bold text-xs shadow-sm hover:border-primary/40 transition-all flex items-center justify-center gap-2.5 active:scale-95 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {isRestoring ? (
            <>
              <span className="w-4 h-4 border-2 border-primary border-t-transparent rounded-full animate-spin" />
              <span>{isPt ? 'Verificando Nuvem...' : 'Checking Cloud...'}</span>
            </>
          ) : (
            <>
              <span className="material-symbols-outlined text-[20px] text-primary">cloud_download</span>
              <span>{isPt ? 'Sincronizar / Restaurar da Nuvem' : 'Sync / Restore from Cloud'}</span>
            </>
          )}
        </button>
      </div>

      {/* Confirmation Modal for Cloud Restore */}
      <AnimatePresence>
        {restoreCandidate && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setRestoreCandidate(null)}
              className="absolute inset-0 bg-black/60 backdrop-blur-sm"
            />

            <motion.div
              initial={{ scale: 0.95, y: 20, opacity: 0 }}
              animate={{ scale: 1, y: 0, opacity: 1 }}
              exit={{ scale: 0.95, y: 20, opacity: 0 }}
              className="bg-surface-container-high/95 backdrop-blur-xl rounded-[2rem] border border-outline-variant/30 shadow-2xl p-6 sm:p-8 max-w-md w-full relative z-10 flex flex-col gap-5"
            >
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-amber-500/10 text-amber-500 flex items-center justify-center">
                  <span className="material-symbols-outlined text-2xl">warning</span>
                </div>
                <div>
                  <h3 className="font-display font-bold text-base text-on-surface">
                    {isPt ? 'Confirmar Restauração da Nuvem' : 'Confirm Cloud Restore'}
                  </h3>
                  <p className="text-xs text-on-surface-variant font-medium">
                    {isPt ? 'Substituição de dados locais' : 'Overwrite local database'}
                  </p>
                </div>
              </div>

              <div className="bg-surface-container-low p-4 rounded-xl border border-outline-variant/20 space-y-2 text-xs text-on-surface-variant">
                <p className="font-medium text-on-surface">
                  {isPt
                    ? 'Foi encontrado um backup válido no seu Google Drive com o seguinte conteúdo:'
                    : 'A valid backup was found in your Google Drive with the following contents:'}
                </p>
                <div className="grid grid-cols-2 gap-2 pt-2">
                  <div className="p-2.5 bg-surface-container rounded-lg">
                    <span className="text-[10px] uppercase font-bold text-on-surface-variant/70 block">
                      {isPt ? 'Jogos' : 'Games'}
                    </span>
                    <span className="text-sm font-bold text-primary">
                      {restoreCandidate.payload.games?.length || 0}
                    </span>
                  </div>
                  <div className="p-2.5 bg-surface-container rounded-lg">
                    <span className="text-[10px] uppercase font-bold text-on-surface-variant/70 block">
                      {isPt ? 'Versão' : 'Version'}
                    </span>
                    <span className="text-sm font-bold text-on-surface">
                      {restoreCandidate.payload.version || '1.7.1'}
                    </span>
                  </div>
                </div>
                {restoreCandidate.fileMeta.modifiedTime && (
                  <p className="text-[11px] pt-1">
                    <span className="font-semibold">{isPt ? 'Data do arquivo:' : 'File date:'}</span>{' '}
                    {new Date(restoreCandidate.fileMeta.modifiedTime).toLocaleString(isPt ? 'pt-BR' : 'en-US')}
                  </p>
                )}
              </div>

              <p className="text-xs text-error font-medium leading-relaxed">
                {isPt
                  ? 'Atenção: Ao restaurar, a biblioteca atual do seu dispositivo será totalmente atualizada com os dados salvos na nuvem.'
                  : 'Warning: Restoring will overwrite your local library and settings with the cloud backup.'}
              </p>

              <div className="flex gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setRestoreCandidate(null)}
                  className="flex-1 py-3 border border-outline-variant/30 text-on-surface rounded-xl font-bold text-xs hover:bg-surface-container transition-all active:scale-95 cursor-pointer"
                >
                  {isPt ? 'Cancelar' : 'Cancel'}
                </button>
                <button
                  type="button"
                  onClick={handleConfirmRestore}
                  className="flex-1 py-3 bg-primary text-on-primary rounded-xl font-bold text-xs shadow-lg shadow-primary/20 hover:brightness-110 active:scale-95 transition-all cursor-pointer"
                >
                  {isPt ? 'Confirmar & Restaurar' : 'Confirm & Restore'}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </section>
  );
}
