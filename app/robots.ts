import {HOME} from '../lib/config';export default function robots(){return {rules:{userAgent:'*',disallow:['/app','/admin','/share/','/api/']},sitemap:HOME+'/sitemap.xml'}}
