import rawMetadata from '../../app_metadata.json';

export interface AppFeatureItem {
  title: string;
  detail: string;
}

export interface AppMetadataConfig {
  appName: string;
  packageId: string;
  version: string;
  versionCode: number;
  buildDate: string;
  repository: string;
  license: string;
  tagline: string;
  shortDescription: string;
  fullDescription: string;
  features: AppFeatureItem[];
}

export const APP_METADATA: AppMetadataConfig = rawMetadata as AppMetadataConfig;
