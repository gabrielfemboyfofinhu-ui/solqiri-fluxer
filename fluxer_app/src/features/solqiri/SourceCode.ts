// SPDX-License-Identifier: AGPL-3.0-or-later

// Solqiri: oferta do código-fonte correspondente (AGPL-3.0-or-later, seção 13).
// O repositório público é o fork Solqiri do Fluxer; cada versão implantada tem a branch
// `solqiri/<versão upstream>` e uma tag `solqiri-<versão upstream>-<n>`.
import Config from '@app/features/app/config/Config';

export const SOLQIRI_SOURCE_REPOSITORY = 'https://github.com/gabrielfemboyfofinhu-ui/solqiri-fluxer';

export const SOLQIRI_SOURCE_URL =
	Config.BUILD_VERSION && Config.BUILD_VERSION !== 'dev'
		? `${SOLQIRI_SOURCE_REPOSITORY}/tree/solqiri/${Config.BUILD_VERSION}`
		: SOLQIRI_SOURCE_REPOSITORY;
