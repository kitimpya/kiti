-- Fix area links that the generic normaliser missed (spelling variants in the sources).
update kiti_private.leader_directory set constituency_code = 'C008', county_code = '002'
where office = 'mp' and constituency = 'Lunga Lunga' and constituency_code is null;
update kiti_private.leader_directory set county_code = '047'
where office = 'woman_rep' and constituency = 'Nairobi City County Woman Representative' and county_code is null;

update kiti_private.parliament_members_archive set constituency_code = 'C288', county_code = '047' where constituency = 'Kamkunji' and constituency_code is null;
update kiti_private.parliament_members_archive set constituency_code = 'C279', county_code = '047' where constituency = 'Royasambu' and constituency_code is null;
update kiti_private.parliament_members_archive set party_certificate = '027' where party = 'JP`' and party_certificate is null;
