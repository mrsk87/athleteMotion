/** Perfil do atleta: dados obrigatórios antes da análise. */

import { ATHLETE_PROFILE_STORAGE_KEY } from '../constants';
import { AthleteProfile } from '../modules/athleteProfile';

export const athleteProfileFeature = {
  computed: {
    /** O perfil tem o mínimo obrigatório (peso + número de sapato)? */
    athleteProfileComplete() {
      return AthleteProfile.isComplete(this.athleteProfile);
    },

    athleteProfileMissingText() {
      return AthleteProfile.missingLabels(AthleteProfile.normalize(this.athleteProfile).missingRequired).join(' e ');
    },

    athleteProfileLine() {
      return AthleteProfile.formatLine(this.athleteProfile);
    },

    /** Notas mecânicas derivadas do perfil (peso → sag, sapato → travessões). */
    athleteProfileNotes() {
      return AthleteProfile.describe(this.athleteProfile);
    },
  },
  methods: {
    /** Lê o perfil guardado localmente (peso e nº de sapato persistem entre sessões). */
    loadAthleteProfileFromStorage() {
      try {
        const raw = window.localStorage.getItem(ATHLETE_PROFILE_STORAGE_KEY);
        if (!raw) return;
        const normalized = AthleteProfile.normalize(JSON.parse(raw));
        this.athleteProfile = {
          weightKg: normalized.weightKg ?? '',
          shoeSizeEu: normalized.shoeSizeEu ?? '',
          waistCm: normalized.waistCm ?? '',
          heightCm: normalized.heightCm ?? '',
          inseamCm: normalized.inseamCm ?? '',
          cleatPosition: normalized.cleatPosition ?? '',
        };
      } catch (err) {
        this.debugLogMgr.addLog('warn', `Perfil do atleta não pôde ser lido: ${err?.message || err}`);
      }
    },

    openProfileModal() {
      this.prefillProfileFromSession();
      this.showProfileModal = true;
    },

    closeProfileModal() {
      this.showProfileModal = false;
      this.profilePendingAction = null;
    },

    /** Valida, guarda e — se havia uma análise à espera do perfil — arranca-a. */
    saveAthleteProfile() {
      const normalized = AthleteProfile.normalize(this.athleteProfile);
      if (normalized.issues.length) {
        this.showToast(`⚠️ ${normalized.issues[0].message}`, 5000);
        return false;
      }
      if (!normalized.complete) {
        this.showToast(
          `⚠️ Falta indicar ${AthleteProfile.missingLabels(normalized.missingRequired).join(' e ')} para uma análise rigorosa.`,
          5000
        );
        return false;
      }

      this.athleteProfile = {
        weightKg: normalized.weightKg,
        shoeSizeEu: normalized.shoeSizeEu,
        waistCm: normalized.waistCm ?? '',
        heightCm: normalized.heightCm ?? '',
        inseamCm: normalized.inseamCm ?? '',
        cleatPosition: normalized.cleatPosition ?? '',
      };
      try {
        window.localStorage.setItem(ATHLETE_PROFILE_STORAGE_KEY, JSON.stringify(this.athleteProfile));
      } catch (err) {
        this.debugLogMgr.addLog('warn', 'Perfil do atleta não pôde ser guardado localmente.');
      }

      const pending = this.profilePendingAction;
      this.showProfileModal = false;
      this.profilePendingAction = null;
      this.showToast('✅ Perfil do atleta registado.');
      if (pending === 'video-analysis') this.startFullVideoAnalysis();
      return true;
    },

    clearAthleteProfile() {
      this.athleteProfile = { weightKg: '', shoeSizeEu: '', waistCm: '', heightCm: '', inseamCm: '', cleatPosition: '' };
      try {
        window.localStorage.removeItem(ATHLETE_PROFILE_STORAGE_KEY);
      } catch (err) {
        // ignorar: o perfil em memória já foi limpo
      }
      this.showToast('Perfil do atleta limpo.');
    },

    /**
     * Reaproveita o que já foi recolhido no passo 1 (peso, sapato, cintura, altura e costura).
     *
     * `override: true` (na entrada do passo 2) faz os dados da sessão vencerem a memória do
     * dispositivo: o atleta acabou de os escrever no passo 1. Sem `override` só se preenchem
     * campos vazios — é o modo usado ao abrir o modal, para não apagar uma edição em curso.
     */
    prefillProfileFromSession({ override = false } = {}) {
      const athlete = this.sessionData?.athlete || {};
      const bike = this.sessionData?.bike || {};
      // O passo 1 envia o perfil em camelCase; a API usa snake_case. Aceitar os dois evita
      // perder o dado conforme a origem (sessão online ou modo local).
      const stepOne = this.sessionData?.athleteProfile || {};
      const firstFilled = (...values) =>
        values.find((value) => value !== null && value !== undefined && value !== '') ?? null;

      const values = {
        weightKg: firstFilled(stepOne.weightKg, stepOne.weight_kg, athlete.weight_kg),
        shoeSizeEu: firstFilled(stepOne.shoeSizeEu, stepOne.shoe_size_eu, athlete.shoe_size_eu),
        waistCm: firstFilled(stepOne.waistCm, stepOne.waist_cm, athlete.waist_cm),
        heightCm: firstFilled(stepOne.heightCm, stepOne.height_cm, athlete.height_cm, athlete.height),
        inseamCm: firstFilled(stepOne.inseamCm, stepOne.inseam_cm, athlete.inseam_cm, athlete.inseam),
        cleatPosition: firstFilled(
          stepOne.cleatPosition,
          stepOne.cleat_position,
          bike.cleat_position,
          bike.cleatPosition
        ),
      };

      Object.entries(values).forEach(([field, value]) => {
        if (value === null) return;
        if (!override && this.athleteProfile[field]) return;
        this.athleteProfile[field] = value;
      });
    },
  },
};
