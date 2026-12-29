import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/contexts/SupabaseAuthContext';
import { useToast } from '@/components/ui/use-toast';

export const useModuleAccessGuard = (requiredModule) => {
  const {
    canAccessOrganizationModule,
    loading,
    organizationLoading
  } = useAuth();

  const navigate = useNavigate();
  const { toast } = useToast();
  const [hasAccess, setHasAccess] = useState(true);

  useEffect(() => {
    if (loading || organizationLoading) return;

    const allowed = !requiredModule ||
      canAccessOrganizationModule(requiredModule);

    setHasAccess(allowed);

    if (!allowed) {
      toast({
        title: 'Acesso Restrito',
        description: 'Você não tem acesso a este módulo.',
        variant: 'destructive'
      });

      const timer = setTimeout(() => navigate('/modules'), 1500);
      return () => clearTimeout(timer);
    }
  }, [
    requiredModule,
    loading,
    organizationLoading,
    canAccessOrganizationModule,
    navigate,
    toast
  ]);

  return { hasAccess, shouldRedirect: !hasAccess };
};
