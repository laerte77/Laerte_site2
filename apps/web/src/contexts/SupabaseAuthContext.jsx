import React, { createContext, useContext, useEffect, useState, useCallback, useMemo, useRef } from 'react';
import { supabase } from '@/lib/customSupabaseClient';
import { useToast } from '@/components/ui/use-toast';
import { useProfileEnsure } from '@/hooks/useProfileEnsure';
import { clearAuthTokens } from '@/lib/tokenUtils';
import { usePermissionsRealtime } from '@/hooks/usePermissionsRealtime';
import { fetchUserOrganizations, fetchOrganizationAuthorizations } from '@/services/organizationService';

const AuthContext = createContext(undefined);
const INACTIVITY_LIMIT = 10 * 60 * 1000;

const timeout = (promise, ms, message) => Promise.race([
  promise,
  new Promise((_, reject) => setTimeout(() => reject(new Error(message)), ms))
]);

export const AuthProvider = ({ children }) => {
  const { toast } = useToast();
  const { ensureProfile } = useProfileEnsure();

  const [user, setUser] = useState(null);
  const [session, setSession] = useState(null);
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [organizations, setOrganizations] = useState([]);
  const [activeOrganization, setActiveOrganization] = useState(null);
  const [organizationModules, setOrganizationModules] = useState([]);
  const [organizationPermissions, setOrganizationPermissions] = useState([]);
  const [organizationLoading, setOrganizationLoading] = useState(false);

  const profileRequest = useRef(0);
  const organizationRequest = useRef(0);
  const userId = useRef(null);
  const lastActivity = useRef(Date.now());
  const timer = useRef(null);
  const loggingOut = useRef(false);

  const clearOrganization = useCallback(() => {
    organizationRequest.current++;
    setOrganizations([]);
    setActiveOrganization(null);
    setOrganizationModules([]);
    setOrganizationPermissions([]);
    setOrganizationLoading(false);
  }, []);

  const refreshProfile = useCallback(async () => {
    if (!user) return;
    const request = ++profileRequest.current;

    try {
      const data = await timeout(ensureProfile(user), 15000, 'Tempo limite ao carregar perfil.');
      if (request !== profileRequest.current) return;
      setProfile(data || null);

      if (data?.data_sharing_preferences) {
        localStorage.setItem('data_sharing_preferences', JSON.stringify(data.data_sharing_preferences));
      } else {
        localStorage.removeItem('data_sharing_preferences');
      }
    } catch (error) {
      console.error('Erro ao carregar perfil:', error);
      if (request === profileRequest.current) setProfile(null);
    }
  }, [user, ensureProfile]);

  const selectOrganization = useCallback(async (id) => {
    if (!user?.id || !organizations.some(org => org.id === id)) {
      return { error: new Error('Organização inválida ou sem vínculo.') };
    }

    const request = ++organizationRequest.current;
    setOrganizationLoading(true);
    setActiveOrganization(null);
    setOrganizationModules([]);
    setOrganizationPermissions([]);

    try {
      const result = await fetchOrganizationAuthorizations(user.id, id);
      if (request !== organizationRequest.current) return { error: null };

      setActiveOrganization({ ...result.organization, papel: result.membership.papel });
      setOrganizationModules(result.modules);
      setOrganizationPermissions(result.permissions);
      return { data: result, error: null };
    } catch (error) {
      toast({ variant: 'destructive', title: 'Erro ao acessar organização', description: error.message });
      return { error };
    } finally {
      if (request === organizationRequest.current) setOrganizationLoading(false);
    }
  }, [user, organizations, toast]);

  const refreshOrganizations = useCallback(async () => {
    if (!user?.id) return;

    const request = ++organizationRequest.current;
    setOrganizationLoading(true);

    try {
      const data = await fetchUserOrganizations(user.id);
      if (request !== organizationRequest.current) return;

      setOrganizations(data);
      if (data.length === 1) {
        const result = await fetchOrganizationAuthorizations(user.id, data[0].id);
        if (request === organizationRequest.current) {
          setActiveOrganization({ ...result.organization, papel: result.membership.papel });
          setOrganizationModules(result.modules);
          setOrganizationPermissions(result.permissions);
        }
      }
    } catch (error) {
      console.error('Erro ao carregar organizações:', error);
      if (request === organizationRequest.current) setOrganizations([]);
    } finally {
      if (request === organizationRequest.current) setOrganizationLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (!user?.id) {
      clearOrganization();
      return;
    }
    refreshOrganizations();
    return () => { organizationRequest.current++; };
  }, [user?.id, refreshOrganizations, clearOrganization]);

  usePermissionsRealtime(user?.id, refreshProfile);

  const signOut = useCallback(async (showToast = false) => {
    if (loggingOut.current) return;
    loggingOut.current = true;
    clearAuthTokens();

    try {
      const { error } = await supabase.auth.signOut();
      if (error) {
        loggingOut.current = false;
        if (showToast) toast({ variant: 'destructive', title: 'Erro ao sair', description: error.message });
        return { error };
      }
      if (showToast) toast({ title: 'Sessão encerrada', description: 'Sessão encerrada por inatividade.' });
      return { error: null };
    } catch (error) {
      loggingOut.current = false;
      return { error };
    }
  }, [toast]);

  const updateActivity = useCallback(() => {
    if (!user || loggingOut.current) return;
    lastActivity.current = Date.now();
    clearTimeout(timer.current);
    timer.current = setTimeout(() => signOut(true), INACTIVITY_LIMIT);
  }, [user, signOut]);

  useEffect(() => {
    if (!user) return;
    const events = ['mousemove', 'mousedown', 'keydown', 'touchstart', 'scroll'];
    events.forEach(event => window.addEventListener(event, updateActivity, { passive: true }));
    updateActivity();

    return () => {
      events.forEach(event => window.removeEventListener(event, updateActivity));
      clearTimeout(timer.current);
    };
  }, [user, updateActivity]);

  useEffect(() => {
    let active = true;
    const { data: { subscription } } = supabase.auth.onAuthStateChange(async (event, currentSession) => {
      if (!active) return;

      const currentUser = currentSession?.user || null;
      setSession(currentSession || null);
      setUser(currentUser);

      if (event === 'SIGNED_OUT' || !currentUser) {
        clearAuthTokens();
        userId.current = null;
        setProfile(null);
        clearOrganization();
        setLoading(false);
        return;
      }

      if (userId.current !== currentUser.id) {
        userId.current = currentUser.id;
        loggingOut.current = false;
        clearOrganization();
      }

      try {
        const data = await timeout(ensureProfile(currentUser), 15000, 'Tempo limite ao carregar perfil.');
        if (active && userId.current === currentUser.id) setProfile(data || null);
      } catch (error) {
        console.error('Erro ao carregar perfil:', error);
        if (active) setProfile(null);
      } finally {
        if (active) setLoading(false);
      }
    });

    supabase.auth.getSession().then(({ data, error }) => {
      if (!active || error) return;
      if (!data.session) setLoading(false);
    }).catch(() => {
      if (active) setLoading(false);
    });

    return () => {
      active = false;
      subscription?.unsubscribe();
      profileRequest.current++;
      organizationRequest.current++;
    };
  }, [ensureProfile, clearOrganization]);

  const isAdmin = profile?.is_admin === true;
  const dataSharingPreferences = profile?.data_sharing_preferences || {};

  const getAllowedModules = useCallback(() => {
    if (isAdmin) return ['pessoal', 'igreja', 'igreja:tesouraria', 'igreja:secretaria', 'lm-impressoes', 'lm_impressoes', 'barbearia', 'entretenimento'];
    let modules = profile?.allowed_modules || [];
    if (typeof modules === 'string') {
      try { modules = JSON.parse(modules); } catch { modules = []; }
    }
    return Array.isArray(modules) ? modules : [];
  }, [isAdmin, profile]);

  const canAccessModule = useCallback((name) => {
    if (isAdmin) return true;
    if (!name) return false;
    const normalized = name.toLowerCase().replace('-', '_');
    return getAllowedModules().some(item =>
      typeof item === 'string' &&
      (item.toLowerCase().replace('-', '_') === normalized ||
        (normalized === 'igreja' && item.toLowerCase().startsWith('igreja:')))
    );
  }, [isAdmin, getAllowedModules]);

  const canAccessOrganizationModule = useCallback(name =>
    !!activeOrganization && organizationModules.some(item =>
      item.modulo_key?.toLowerCase() === name?.toLowerCase() && item.ativo
    ), [activeOrganization, organizationModules]);

  const getMenuPermission = useCallback((moduleKey, menuKey) => {
    const item = organizationPermissions.find(permission =>
      permission.modulo_key?.toLowerCase() === moduleKey?.toLowerCase() &&
      permission.menu_key?.toLowerCase() === menuKey?.toLowerCase()
    );

    return {
      pode_visualizar: item?.pode_visualizar === true,
      pode_criar: item?.pode_criar === true,
      pode_editar: item?.pode_editar === true,
      pode_excluir: item?.pode_excluir === true
    };
  }, [organizationPermissions]);

  const signIn = useCallback(async (email, password) => {
    const result = await supabase.auth.signInWithPassword({ email, password });
    if (result.error) toast({ variant: 'destructive', title: 'Erro no Login', description: 'Credenciais inválidas ou erro de rede.' });
    else lastActivity.current = Date.now();
    return result;
  }, [toast]);

  const signUp = useCallback((email, password, options) =>
    supabase.auth.signUp({ email, password, options }), []);

  const value = useMemo(() => ({
    user, session, profile, loading, isAdmin,
    userModules: getAllowedModules(),
    dataSharingPreferences,
    getAllowedModules, canAccessModule,
    organizations, activeOrganization, organizationModules,
    organizationPermissions, organizationLoading,
    refreshOrganizations, selectOrganization,
    canAccessOrganizationModule, getMenuPermission,
    signIn, signUp, signOut, refreshProfile
  }), [
    user, session, profile, loading, isAdmin, getAllowedModules,
    dataSharingPreferences, canAccessModule, organizations,
    activeOrganization, organizationModules, organizationPermissions,
    organizationLoading, refreshOrganizations, selectOrganization,
    canAccessOrganizationModule, getMenuPermission,
    signIn, signUp, signOut, refreshProfile
  ]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within an AuthProvider');
  return context;
};


