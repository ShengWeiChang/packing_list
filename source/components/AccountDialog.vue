<!--
Login layout adapted from shadcn-vue login-03 (MIT, Copyright (c) 2023 unovue).
https://www.shadcn-vue.com/r/styles/new-york-v4/login-03.json
See source/assets/auth/shadcn-license.txt for the upstream license.
Adaptations: existing theme tokens, Firebase email link instead of password,
official Google artwork, development-only account content.
-->
<template>
  <p
    v-if="automaticSigningIn"
    class="sr-only"
    role="status"
    data-testid="account-auto-sign-in"
  >
    {{ $t('account.busy') }}
  </p>
  <AppDialog
    :visible="visible"
    :title="
      $t(
        user && (!emailLink || offerCurrentAccount) ? 'account.accountTitle' : 'account.signInTitle'
      )
    "
    :description="
      emailLink || user
        ? undefined
        : $t(
            accountChecklistPreview
              ? 'account.signInImportDescription'
              : 'account.signInDescription'
          )
    "
    :close-label="$t('account.close')"
    :return-focus="returnFocus"
    test-id="account"
    @close="closeDialog"
  >
    <p
      v-if="restoring"
      class="text-sm text-secondary"
      role="status"
    >
      {{ $t('account.restoring') }}
    </p>
    <p
      v-if="error"
      class="mb-4 text-sm text-danger-text"
      role="alert"
      data-testid="account-error"
    >
      {{ $t(`account.${error}`) }}
    </p>
    <p
      v-if="message"
      class="mb-4 text-sm text-primary"
      role="status"
      data-testid="account-status"
    >
      {{ $t(`account.${message}`) }}
    </p>
    <p
      v-if="quarantined || handoffBlocked"
      class="mb-4 text-sm text-danger-text"
      role="alert"
      data-testid="account-handoff-blocked"
    >
      {{ $t('account.handoffBlocked') }}
    </p>
    <button
      v-if="handoffBlocked && user && emailLink && !offerCurrentAccount && !restoring"
      type="button"
      class="touch-target mb-4 w-full rounded-lg border border-border-color-light px-4 py-2 text-sm text-primary"
      :disabled="busy"
      data-testid="account-continue-current"
      @click="continueCurrentAccount"
    >
      {{ $t('account.continueCurrent') }}
    </button>
    <p
      v-if="sessionChangeBlocked && !quarantined && !handoffBlocked"
      class="mb-4 text-sm text-secondary"
      role="status"
    >
      {{ $t('account.checklistsFinishEdit') }}
    </p>
    <div
      v-if="!restoring && user && !emailLink"
      class="space-y-6"
    >
      <div class="space-y-4">
        <div class="flex items-center gap-3">
          <AccountAvatar
            :photo-url="photoForUser(user)"
            size="profile"
          />
          <p
            class="min-w-0 break-words text-sm"
            data-testid="account-identity"
          >
            {{ $t('account.signedIn', { email: user.email || user.displayName || user.uid }) }}
          </p>
        </div>
        <button
          type="button"
          class="touch-target rounded-lg border border-border-color-light px-4 py-2 text-primary hover:bg-interactive-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-interactive-focus disabled:opacity-50"
          :disabled="busy || !ready || sessionChangeBlocked"
          data-testid="account-sign-out"
          @click="signOut"
        >
          {{ $t('account.signOut') }}
        </button>
      </div>
      <p class="text-xs leading-relaxed text-secondary">
        {{ $t(accountChecklistPreview ? 'account.checklistsPreview' : 'account.localOnly') }}
      </p>
    </div>
    <div
      v-else-if="!restoring && ready && offerCurrentAccount"
      class="space-y-5"
    >
      <div class="flex items-center gap-3">
        <AccountAvatar
          :photo-url="photoForUser(user)"
          size="profile"
        />
        <p
          class="min-w-0 break-words text-sm"
          data-testid="account-current-identity"
        >
          {{
            $t('account.currentAccount', { email: user?.email || user?.displayName || user?.uid })
          }}
        </p>
      </div>
      <p class="text-sm leading-relaxed text-secondary">{{ $t('account.alreadySignedInLink') }}</p>
      <button
        type="button"
        class="touch-target min-h-11 w-full rounded-lg px-4 py-2 text-sm font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-interactive-focus disabled:opacity-50"
        :disabled="busy"
        data-account-primary
        data-testid="account-continue-current"
        @click="continueCurrentAccount"
      >
        {{ $t('account.continueCurrent') }}
      </button>
      <button
        type="button"
        class="touch-target w-full rounded-lg border border-border-color-light px-4 py-2 text-sm text-primary hover:bg-interactive-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-interactive-focus disabled:opacity-50"
        :disabled="busy"
        data-testid="account-use-link"
        @click="expandEmailLink"
      >
        {{ $t('account.useEmailLink') }}
      </button>
    </div>
    <form
      v-else-if="!restoring && ready"
      class="space-y-5"
      @submit.prevent="submitEmail"
    >
      <template v-if="!emailLink">
        <button
          type="button"
          class="touch-target flex min-h-11 w-full items-center justify-center gap-2.5 rounded-lg border px-3 py-2 text-sm font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-interactive-focus disabled:opacity-50"
          :disabled="busy || !popupReady"
          data-account-google
          data-testid="account-google"
          @click="googleSignIn"
        >
          <img
            :src="googleLogo"
            class="size-5 shrink-0"
            width="20"
            height="20"
            alt=""
          />
          <span>{{ $t('account.google') }}</span>
        </button>
        <div
          class="flex items-center gap-3"
          aria-hidden="true"
        >
          <div class="h-px flex-1 bg-border-color-light" />
          <span class="text-xs text-secondary">{{ $t('account.or') }}</span>
          <div class="h-px flex-1 bg-border-color-light" />
        </div>
      </template>
      <template v-if="emailLink">
        <p
          v-if="user"
          class="text-sm leading-relaxed text-secondary"
          data-testid="account-current-identity"
        >
          {{ $t('account.currentAccount', { email: user.email || user.displayName || user.uid }) }}
        </p>
        <p class="text-sm leading-relaxed text-secondary">
          {{ $t('account.linkPrompt') }}
        </p>
        <p
          v-if="callbackNeedsEmail"
          class="text-sm leading-relaxed text-secondary"
        >
          {{ $t('account.callbackContext') }}
        </p>
      </template>
      <div class="space-y-2">
        <label
          class="block text-sm font-medium text-primary"
          for="account-email"
          >{{ $t('account.email') }}
          <input
            id="account-email"
            ref="emailInput"
            v-model="email"
            class="min-h-11 w-full rounded-lg border border-border-color-light bg-bg-primary px-3 py-2 text-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-interactive-focus"
            type="email"
            autocomplete="email"
            :readonly="Boolean(sentEmail)"
            required
            :disabled="busy"
            data-testid="account-email"
          />
        </label>
      </div>
      <button
        type="submit"
        class="touch-target min-h-11 w-full rounded-lg px-4 py-2 text-sm font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-interactive-focus disabled:opacity-50"
        :disabled="busy || (!emailLink && Boolean(sentEmail))"
        data-account-primary
        data-testid="account-email-submit"
      >
        {{
          $t(
            emailLink
              ? 'account.completeLink'
              : sendingEmail
                ? 'account.sendingLink'
                : sentEmail
                  ? 'account.linkSent'
                  : 'account.sendLink'
          )
        }}
      </button>
      <template v-if="confirmationEmail">
        <p
          class="text-sm leading-relaxed text-secondary"
          role="status"
          data-testid="account-switch-warning"
        >
          {{
            quarantined
              ? $t('account.confirmReturn')
              : $t('account.switchWarning', {
                  current: user?.email || user?.displayName || user?.uid,
                  next: confirmationEmail,
                })
          }}
        </p>
        <button
          type="button"
          class="touch-target min-h-11 w-full rounded-lg px-4 py-2 text-sm font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-interactive-focus disabled:opacity-50"
          :disabled="busy"
          data-account-primary
          data-testid="account-switch-confirm"
          @click="completeConfirmedLink"
        >
          {{ $t('account.switchConfirm') }}
        </button>
      </template>
      <button
        v-if="emailLink"
        type="submit"
        class="touch-target w-full rounded-lg border border-border-color-light px-4 py-2 text-sm text-primary hover:bg-interactive-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-interactive-focus disabled:opacity-50"
        name="resend"
        :disabled="busy"
        data-testid="account-email-resend"
      >
        {{ $t(sendingEmail ? 'account.sendingLink' : 'account.resendLink') }}
      </button>
      <button
        v-if="emailLink"
        type="button"
        class="touch-target w-full rounded-lg px-2 py-1 text-sm text-secondary underline-offset-4 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-interactive-focus disabled:opacity-50"
        :disabled="busy"
        data-testid="account-link-cancel"
        @click="closeDialog"
      >
        {{ $t('account.cancelLink') }}
      </button>
      <div
        v-if="sentEmail"
        class="flex flex-wrap items-center justify-between gap-2"
      >
        <button
          v-if="!emailLink"
          type="submit"
          class="touch-target rounded-lg px-2 py-1 text-sm text-secondary underline-offset-4 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-interactive-focus disabled:opacity-50"
          name="resend"
          :disabled="busy"
          data-testid="account-email-resend"
        >
          {{ $t(sendingEmail ? 'account.sendingLink' : 'account.resendLink') }}
        </button>
        <button
          type="button"
          class="touch-target rounded-lg px-2 py-1 text-sm text-secondary underline-offset-4 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-interactive-focus disabled:opacity-50"
          :disabled="busy"
          data-testid="account-email-change"
          @click="changeEmail"
        >
          {{ $t('account.changeEmail') }}
        </button>
      </div>
    </form>
    <p
      v-if="busy && !sendingEmail"
      class="mt-4 text-sm text-secondary"
      role="status"
    >
      {{ $t('account.busy') }}
    </p>
  </AppDialog>
</template>

<script setup lang="ts">
import type { User } from 'firebase/auth';
import { computed, nextTick, onMounted, onUnmounted, ref, shallowRef, watch } from 'vue';

import googleLogo from '../assets/auth/google-g.svg';
import { getAuthService, type GuestImportSignIn } from '../services/authService';
import AccountAvatar from './AccountAvatar.vue';
import AppDialog from './AppDialog.vue';

const props = defineProps<{
  visible: boolean;
  returnFocus?: HTMLElement | null;
  accountChecklistPreview?: boolean;
  sessionChangeBlocked?: boolean;
  prepareSessionChange?: (proceed: () => void) => void;
}>();
const emit = defineEmits<{
  close: [];
  'request-open': [];
  'signed-in': [result?: GuestImportSignIn];
  'continue-current': [];
  'session-state': [
    status: 'restoring' | 'signed-in' | 'signed-out' | 'unavailable',
    identity: string,
    photoUrl: string,
    uid?: string,
  ];
}>();

const user = shallowRef<User | null>(null);
const photoForUser = (value: User | null) =>
  value?.photoURL ||
  value?.providerData?.find((provider) => provider.providerId === 'google.com')?.photoURL ||
  '';
const email = ref('');
const emailLink = ref(false);
const callbackNeedsEmail = ref(false);
const linkExpanded = ref(false);
const offerCurrentAccount = computed(() =>
  Boolean(user.value && emailLink.value && !linkExpanded.value && !automaticSigningIn.value)
);
const confirmationEmail = ref('');
const restoring = ref(true);
const ready = ref(false);
const quarantined = ref(false);
const handoffBlocked = ref(false);
const popupReady = ref(!props.accountChecklistPreview);
const sessionBlocked = computed(() => props.sessionChangeBlocked && !quarantined.value);
const busy = ref(false);
const automaticSigningIn = ref(false);
const sendingEmail = ref(false);
const sentEmail = ref<string | null>(null);
const emailInput = ref<HTMLInputElement | null>(null);
let signInInProgress = false;
let automaticEmail: string | null = null;
const error = ref('');
const message = ref('');
let service: ReturnType<typeof getAuthService> | undefined;
let unsubscribe: (() => void) | undefined;
let epoch = 0;
let disposed = false;
let dismissedAttempt = false;
let observedUid: string | null = null;
let identityVersion = 0;
let invalidCallback = false;
watch(
  email,
  () => {
    confirmationEmail.value = '';
  },
  { flush: 'sync' }
);

watch(
  () => props.sessionChangeBlocked,
  (dirty) => {
    if (props.accountChecklistPreview) service?.setAccountDraft(Boolean(dirty));
  },
  { flush: 'sync' }
);
watch(
  () =>
    props.accountChecklistPreview &&
    ready.value &&
    props.visible &&
    !quarantined.value &&
    !user.value &&
    !emailLink.value &&
    !sentEmail.value &&
    !busy.value,
  (eligible, _, onCleanup) => {
    if (!eligible) return;
    const release = service!.reservePopup((value) => {
      popupReady.value = value;
    });
    onCleanup(() => {
      release();
      popupReady.value = false;
    });
  }
);
const blocked = (cause: unknown) =>
  (cause as { code?: string })?.code === 'account/handoff-blocked';

const discardCallback = () => {
  service?.discardEmailLink();
  emailLink.value = false;
  callbackNeedsEmail.value = false;
  linkExpanded.value = false;
  confirmationEmail.value = '';
  automaticEmail = null;
};
const closeDialog = () => {
  dismissedAttempt = true;
  handoffBlocked.value = false;
  // Firebase's pending SDK operation is not cancellable. Dismiss its UI only;
  // preserve the callback until it settles, and do not reopen on a late error.
  if (!busy.value && (emailLink.value || invalidCallback)) {
    if (emailLink.value) discardCallback();
    invalidCallback = false;
    error.value = '';
    message.value = '';
  }
  emit('close');
};
const continueCurrentAccount = () => {
  if (busy.value || !ready.value || !user.value) return;
  discardCallback();
  handoffBlocked.value = false;
  error.value = '';
  message.value = '';
  // Return to the checklist using the existing dialog/drawer completion path;
  // keeping the current session requires no new SDK authentication operation.
  emit('continue-current');
};
const expandEmailLink = async () => {
  if (busy.value || !ready.value) return;
  linkExpanded.value = true;
  await nextTick();
  emailInput.value?.focus();
};
const needsAccountSwitch = (address: string) =>
  Boolean(user.value && user.value.email?.toLowerCase() !== address.toLowerCase());

const errorKey = (cause: unknown) => {
  const code = (cause as { code?: string })?.code || '';
  if (code.includes('popup') || code.includes('cancelled-popup')) return 'popup';
  if (code.includes('expired')) return 'expired';
  if (code.includes('invalid-action') || code.includes('invalid-email')) return 'linkFailed';
  if (code.includes('network') || code.includes('unavailable')) return 'network';
  if (code.includes('too-many') || code.includes('quota')) return 'quota';
  if (code.includes('unauthorized-domain')) return 'unauthorized';
  return 'error';
};

const run = async (action: () => Promise<void>) => {
  if (busy.value || !ready.value) return;
  const version = epoch;
  invalidCallback = false;
  handoffBlocked.value = false;
  busy.value = true;
  error.value = '';
  message.value = '';
  try {
    await action();
  } catch (cause) {
    if (!disposed && blocked(cause)) handoffBlocked.value = true;
    else if (!disposed && epoch === version) error.value = errorKey(cause);
  } finally {
    if (!disposed && epoch === version) {
      busy.value = false;
    }
  }
};

// Auth observers can run before the SDK sign-in promise resolves. Completion
// belongs to this initiated attempt, not to observer epochs or restored sessions.
const signIn = async (action: () => Promise<GuestImportSignIn | void>, automatic = false) => {
  if (signInInProgress || busy.value || !ready.value || sessionBlocked.value) return;
  const startedIdentityVersion = identityVersion;
  const startedUid = observedUid;
  dismissedAttempt = false;
  invalidCallback = false;
  signInInProgress = true;
  automaticSigningIn.value = automatic;
  handoffBlocked.value = false;
  busy.value = true;
  error.value = '';
  message.value = '';
  try {
    const result = await action();
    if (!disposed) {
      emailLink.value = false;
      if (result) emit('signed-in', result);
      else emit('signed-in');
    }
  } catch (cause) {
    if (!disposed && blocked(cause)) {
      handoffBlocked.value = true;
      if (!dismissedAttempt) emit('request-open');
      return;
    }
    if (!disposed && props.accountChecklistPreview && !observedUid && emailLink.value) {
      // The previous account may already be cleared when link redemption fails.
      // Leave the guest session usable and the callback available for correction.
      if (!dismissedAttempt) {
        error.value = errorKey(cause);
        emit('request-open');
      }
      return;
    }
    if (!disposed && observedUid !== startedUid && emailLink.value) {
      // A different session won while this callback was in flight. Abandon only
      // the failed local callback, never the newer Firebase session.
      discardCallback();
    }
    if (!disposed && identityVersion === startedIdentityVersion && !dismissedAttempt) {
      error.value = errorKey(cause);
      if (automatic) emit('request-open');
    }
  } finally {
    signInInProgress = false;
    if (!disposed) {
      automaticSigningIn.value = false;
      busy.value = false;
    }
  }
};
const prepareSignIn = (action: () => Promise<GuestImportSignIn | void>, automatic = false) => {
  if (sessionBlocked.value) {
    handoffBlocked.value = true;
    if (automatic) emit('request-open');
    return;
  }
  const proceed = () => void signIn(action, automatic);
  if (props.prepareSessionChange) props.prepareSessionChange(proceed);
  else proceed();
};
const googleSignIn = () => {
  // Template navigation may defer its continuation until a separate save.
  // In that case return to this button for a fresh gesture.
  let clicking = true;
  prepareSignIn(() => {
    if (props.accountChecklistPreview && !clicking) {
      throw Object.assign(new Error('Google sign-in requires a click'), {
        code: 'auth/popup-blocked',
      });
    }
    return service!.signInWithGoogle();
  });
  clicking = false;
};
const completeLink = (address: string, automatic = false) => {
  if (busy.value || !ready.value) return;
  if (quarantined.value || needsAccountSwitch(address)) {
    confirmationEmail.value = address;
    if (automatic) emit('request-open');
    return;
  }
  return prepareSignIn(() => service!.completeEmailLink(address), automatic);
};
const completeConfirmedLink = () => {
  const address = confirmationEmail.value;
  if (!address || address !== email.value.trim()) return;
  if (quarantined.value) return prepareSignIn(() => service!.completeEmailLink(address, true));
  return prepareSignIn(() => service!.completeEmailLink(address));
};
const submitEmail = (event?: Event) => {
  const address = email.value.trim();
  const resending = (event as SubmitEvent)?.submitter?.getAttribute('name') === 'resend';
  if (emailLink.value && !resending) {
    return completeLink(address);
  }
  if (sentEmail.value && !resending) return;
  return run(async () => {
    const version = epoch;
    sendingEmail.value = true;
    try {
      const importRetained = await service!.sendEmailLink(address);
      if (!disposed && epoch === version) {
        if (emailLink.value) discardCallback();
        sentEmail.value = address;
        message.value = importRetained === false ? 'sentWithoutGuestImport' : 'sent';
      }
    } finally {
      if (!disposed && epoch === version) sendingEmail.value = false;
    }
  });
};
const changeEmail = async () => {
  sentEmail.value = null;
  message.value = '';
  error.value = '';
  await nextTick();
  emailInput.value?.focus();
};
const signOut = () => {
  if (!props.sessionChangeBlocked) return run(() => service!.signOut());
};

onMounted(() => {
  emit('session-state', 'restoring', '', '');
  try {
    service = getAuthService();
    if (props.accountChecklistPreview) service.setAccountDraft(Boolean(props.sessionChangeBlocked));
    emailLink.value = service.isEmailLink();
    invalidCallback = service.isInvalidEmailLink();
    if (invalidCallback) {
      discardCallback();
      error.value = 'invalidLink';
      emit('request-open');
    }
    if (emailLink.value) {
      automaticEmail = service.getPendingEmail();
      callbackNeedsEmail.value = !automaticEmail;
      if (!automaticEmail) emit('request-open');
    }
    unsubscribe = service.subscribe(
      (value, locked = false) => {
        const unchanged =
          ready.value && observedUid === (value?.uid ?? null) && quarantined.value === locked;
        quarantined.value = locked;
        if (locked && !unchanged) emit('request-open');
        const nextUid = value?.uid || null;
        if (nextUid !== observedUid) {
          identityVersion++;
          linkExpanded.value = false;
        }
        observedUid = nextUid;
        emit(
          'session-state',
          locked ? 'restoring' : value ? 'signed-in' : 'signed-out',
          value?.displayName || value?.email || '',
          photoForUser(value),
          ...(props.accountChecklistPreview && value ? ([value.uid] as const) : ([] as const))
        );
        restoring.value = false;
        if (props.accountChecklistPreview && unchanged) return;
        confirmationEmail.value = '';
        handoffBlocked.value = false;
        epoch++;
        user.value = value;
        email.value = '';
        sentEmail.value = null;
        sendingEmail.value = false;
        error.value = invalidCallback ? 'invalidLink' : '';
        message.value = '';
        if (!signInInProgress) busy.value = false;
        ready.value = true;
        if (locked && emailLink.value) {
          // A saved address is neither proof of ownership nor consent to change shared Auth.
          automaticEmail = null;
          callbackNeedsEmail.value = true;
        }
        if (automaticEmail) {
          const address = automaticEmail;
          automaticEmail = null;
          email.value = address;
          void completeLink(address, true);
        }
      },
      () => {
        epoch++;
        identityVersion++;
        restoring.value = false;
        ready.value = false;
        error.value = 'unavailable';
        emit('session-state', 'unavailable', '', '');
        if (emailLink.value) emit('request-open');
      },
      () => {
        restoring.value = true;
        emit('session-state', 'restoring', '', '');
      }
    );
  } catch {
    restoring.value = false;
    error.value = 'unavailable';
    emit('session-state', 'unavailable', '', '');
  }
});
onUnmounted(() => {
  disposed = true;
  epoch++;
  unsubscribe?.();
  if (props.accountChecklistPreview) service?.setAccountDraft(false);
});
</script>

<style scoped>
[data-account-primary] {
  background: var(--text-primary);
  color: var(--bg-primary);
}
[data-account-google] {
  background: #fff;
  border-color: #747775;
  color: #1f1f1f;
}
:root[data-theme='dark'] [data-account-google] {
  background: #131314;
  border-color: #8e918f;
  color: #e3e3e3;
}
</style>
