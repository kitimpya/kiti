import type {MetadataRoute} from 'next';import {HOME} from '../lib/config';
// Private pages answer "noindex" (next.config.ts). They are not blocked here, because a robot must be able to read that answer.
export default function robots():MetadataRoute.Robots{return {rules:{userAgent:'*',allow:'/',disallow:'/api/'},sitemap:HOME+'/sitemap.xml'}}
