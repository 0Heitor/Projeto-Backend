import ItemCacamba from "../modelo/itemCacamba.js";
import Locacao from "../modelo/locacao.js";
import Cliente from "../modelo/cliente.js";

export default class LocacaoDAO{
    async gravar(locacao, conexao){
        if(locacao instanceof Locacao){
            const sql = "INSERT INTO locacoes (loc_cli_id, loc_data_entrega, loc_data_retirada_prevista, loc_endereco_entrega, loc_valor_total, loc_status, loc_latitude, loc_longitude) VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING loc_id";
            const parametros = [locacao.cliente.id, locacao.data_entrega, locacao.data_retirada_prevista, locacao.endereco_entrega, locacao.valor_total, locacao.status, locacao.latitude, locacao.longitude];
            const retorno = await conexao.query(sql, parametros);
            locacao.id = retorno.rows[0].loc_id;
        }
    }

    async atualizar(locacao, conexao){
        if(locacao instanceof Locacao){
            const sql = "UPDATE locacoes SET loc_cli_id = $1, loc_data_entrega = $2, loc_data_retirada_prevista = $3, loc_data_retirada_real = $4, loc_endereco_entrega = $5, loc_valor_total = $6, loc_status = $7, loc_ativo = $8, loc_atualizado_em = $9, loc_latitude = $10, loc_longitude = $11 WHERE loc_id = $12";
            const parametros = [locacao.cliente.id, locacao.data_entrega, locacao.data_retirada_prevista, locacao.data_retirada_real, locacao.endereco_entrega, locacao.valor_total, locacao.status, locacao.ativo, locacao.atualizado_em, locacao.latitude, locacao.longitude, locacao.id];
            await conexao.query(sql, parametros);
        }
    }

    async excluir(locacao, conexao){
        if(locacao instanceof Locacao){
            const sql = "DELETE FROM locacoes WHERE loc_id = $1";
            const parametros = [locacao.id];
            await conexao.query(sql, parametros);
        }
    }

    async consultar(locacao, filtro, conexao){
        let sql = `
            SELECT 
                l.*, 
                c.*, 
                COUNT(*) OVER() as total_geral
            FROM locacoes l 
            INNER JOIN clientes c ON l.loc_cli_id = c.cli_id  
            WHERE 1=1`;
        //(SELECT json_agg(i.*) FROM itens_compra i WHERE i.itc_com_id = c.com_id) AS itens_compra
        let parametros=[];
        let listaLocacoes = [];
        let totalRegistros = 0;
        let i=1;

        if(locacao.id && locacao.id !== '' && locacao.id !== '0'){
            sql += ` AND l.loc_id = $${i}`;
            parametros.push(locacao.id);
            i++;
        }
        if(locacao.cliente && locacao.cliente.nome !== ''){
            sql += ` AND c.cli_nome ILIKE $${i}`;
            parametros.push(`%${locacao.cliente.nome}%`);
            i++;
        }
        if(locacao.valor_total && locacao.valor_total !== ""){
            sql += ` AND l.loc_valor_total = $${i}`;
            parametros.push(locacao.valor_total);
            i++;
        }
        if(locacao.status && locacao.status !== ''){
            sql += ` AND l.loc_status = $${i}`;
            parametros.push(locacao.status);
            i++;
        }
        if(locacao.ativo !== undefined && locacao.ativo !== ''){
            sql += ` AND l.loc_ativo = $${i}`;
            parametros.push(locacao.ativo);
            i++;
        }
        if(filtro.dataInicio !== undefined && filtro.dataFim !== undefined && filtro.dataInicio != '' && filtro.dataFim != ''){
            sql += ` AND l.loc_data_entrega BETWEEN $${i} AND $${i+1}`;
            parametros.push(filtro.dataInicio);
            parametros.push(filtro.dataFim);
            i+=2;
        }
        if(locacao.data_compra && locacao.data_compra !== ""){
            sql += ` AND l.loc_data_compra::date = $${i}`;
            parametros.push(locacao.data_compra);
            i++;
        }
        if(locacao.criado_em && locacao.criado_em !== ""){
            sql += ` AND l.loc_criado_em::date = $${i}`;
            parametros.push(locacao.criado_em);
            i++;
        }
        if(locacao.atualizado_em && locacao.atualizado_em !== ""){
            sql += ` AND l.loc_atualizado_em::date = $${i}`;
            parametros.push(locacao.atualizado_em);
            i++;
        }
        if (filtro.status_cacamba !== undefined && filtro.status_cacamba !== "") {
            sql += `
                AND EXISTS (
                    SELECT 1
                    FROM itens_cacamba ic
                    WHERE ic.itc_loc_id = l.loc_id
                    AND ic.itc_status_item = $${i}
                )
            `;
            parametros.push(filtro.status_cacamba);
            i++;
        }
        sql += " ORDER BY l.loc_data_pedido DESC";
        if(filtro.limit && filtro.limit != ""){
            sql += ` LIMIT $${i}`;
            parametros.push(parseInt(filtro.limit));
            i++;
        }
        if(filtro.offset && filtro.offset != ""){
            sql += ` OFFSET $${i}`
            parametros.push(parseInt(filtro.offset));
        }

        const resultado = await conexao.query(sql, parametros);
        const registros = resultado.rows;
        totalRegistros = registros.length > 0 ? parseInt(registros[0].total_geral) : 0;
        for(const registro of registros){
            //const usuario = new Usuario(registro.usu_id, registro.usu_nome, registro.usu_email, "", registro.usu_nivel, registro.usu_ativo, registro.usu_ultimo_login, registro.usu_criado_em, "", "", 0);
            const cliente = new Cliente(registro.cli_id, registro.cli_nome, registro.cli_cpf_cnpj, registro.cli_rg, registro.cli_data_nascimento, registro.cli_profissao, registro.cli_local_trabalho, registro.cli_telefone, registro.cli_cep, registro.cli_endereco, registro.cli_ativo, registro.cli_observacoes, registro.cli_criado_em);
            const itenscacamba = new ItemCacamba(0, {id: registro.loc_id}, {}, 0, registro.loc_data_retirada_real, filtro.status_cacamba, "", "", "");
            const item = await itenscacamba.consultar({}, conexao);

            const locacao = new Locacao(registro.loc_id, cliente, item.lista, registro.loc_data_pedido, registro.loc_data_entrega, registro.loc_data_retirada_prevista, registro.loc_data_retirada_real, registro.loc_endereco_entrega, registro.loc_valor_total, registro.loc_status, registro.loc_latitude, registro.loc_longitude, registro.loc_ativo, registro.loc_atualizado_em, registro.loc_criado_em);
            listaLocacoes.push(locacao);
        }
        return{
            lista: listaLocacoes,
            total: totalRegistros
        };
    }
}