import React, { useState, useEffect, useCallback } from 'react';
import { supabase } from '@/lib/customSupabaseClient';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { RefreshCw, Database } from 'lucide-react';
import { useToast } from '@/components/ui/use-toast';
import { useAuth } from '@/contexts/SupabaseAuthContext';

export default function SupabaseConnectionStatus() {
  const { user, loading } = useAuth();
  const { toast } = useToast();
  const [status, setStatus] = useState('connecting');

  const checkConnection = useCallback(async (silent = true) => {
    if (!user) return;

    setStatus('connecting');

    try {
      const { error } = await supabase
        .from('profiles')
        .select('id')
        .limit(1);

      if (!error || error.code === 'PGRST116') {
        setStatus('connected');

        if (!silent) {
          toast({
            title: 'Conexão restabelecida',
            description: 'O sistema está conectado ao banco.'
          });
        }
      } else {
        setStatus('error');

        if (!silent) {
          toast({
            title: 'Erro de conexão',
            description: 'Não foi possível conectar ao banco.',
            variant: 'destructive'
          });
        }
      }
    } catch (error) {
      console.error('Erro de conexão:', error);
      setStatus('error');
    }
  }, [user, toast]);

  // Verifica somente na inicialização da sessão.
  // Não atualiza nem reinicializa a tela ao trocar de janela.
  useEffect(() => {
    if (!loading && user) {
      checkConnection(true);
    }

    if (!user) {
      setStatus('connecting');
    }
  }, [loading, user?.id, checkConnection]);

  if (loading || !user || status === 'connected') {
    return null;
  }

  return (
    <div className="fixed bottom-3 right-3 z-50 flex items-center gap-2 rounded-full border border-border bg-card p-2 shadow-lg">
      {status === 'connecting' ? (
        <Badge variant="outline" className="gap-2">
          <RefreshCw className="h-4 w-4 animate-spin" />
          Verificando conexão...
        </Badge>
      ) : (
        <>
          <Badge variant="destructive" className="gap-2">
            <Database className="h-4 w-4" />
            Banco offline
          </Badge>

          <Button
            variant="ghost"
            size="icon"
            onClick={() => checkConnection(false)}
            title="Tentar reconectar"
          >
            <RefreshCw className="h-4 w-4" />
          </Button>
        </>
      )}
    </div>
  );
}

